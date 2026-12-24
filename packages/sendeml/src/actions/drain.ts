import fs from "node:fs/promises";

import { createMailer, type Mailer, type SendResult } from "../smtp.js";
import { canWrite, isDir, lsDir, moveInto } from "../utils/dir.js";
import { holdSignals } from "../utils/interrupt.js";
import { isLockFile, lockDir } from "../utils/lock.js";
import type { hsendDirOptions } from "../types.js";

/** Throws if the file cannot be read or used. */
export type SendFile = (mailer: Mailer, file: string) => Promise<SendResult>;

type DrainOptions = {
    /** A file for which this is false is left alone and does not count. */
    isReady: (file: string) => boolean;
    /** All messages have one sender, so refusing it refuses every message. */
    sameSender?: boolean;
};

/** Name the recipients that did not get a message which others did. */
export function reportRejected(rejected: string[]) {
    if (rejected.length > 0) {
        console.error(`Refused for: ${rejected.join(", ")}`);
        process.exitCode = 1;
    }
}

/** What is wrong with the directories, checked before anything is sent. */
async function findDirProblem({ dir, moveDest, failDest }: hsendDirOptions): Promise<string | null> {
    if (!(await isDir(dir))) {
        return `Dir not found: ${dir}`;
    }

    // A message that is sent but cannot be moved stays where it is, and the next
    // run would send it again.
    if (!(await isDir(moveDest))) {
        return `Move dir not found: ${moveDest}`;
    }

    if (!(await canWrite(moveDest))) {
        return `Cannot write to the move dir: ${moveDest}`;
    }

    const source = await fs.realpath(dir);
    const sent = await fs.realpath(moveDest);

    // Everything would stay in the queue and be sent again by the next run.
    if (source === sent) {
        return `Move dir must not be the dir that is sent: ${moveDest}`;
    }

    if (failDest !== undefined) {
        if (!(await isDir(failDest))) {
            return `Fail dir not found: ${failDest}`;
        }

        if (!(await canWrite(failDest))) {
            return `Cannot write to the fail dir: ${failDest}`;
        }

        const failed = await fs.realpath(failDest);

        if (failed === source || failed === sent) {
            return `Fail dir must be neither the dir that is sent nor the move dir: ${failDest}`;
        }
    }

    return null;
}

async function canConnect({ transport }: Mailer): Promise<boolean> {
    try {
        await transport.verify();
        return true;
    } catch {
        return false;
    }
}

/**
 * Send every file in `options.dir` over one connection, moving each one to
 * `options.moveDest` once the server has accepted it. Anything short of complete
 * success sets exit code 1. A wrong directory, or one that another run is
 * using, sets 2.
 */
export async function drainDir(options: hsendDirOptions, send: SendFile, drain: DrainOptions) {
    const problem = await findDirProblem(options);

    if (problem) {
        console.error(problem);
        process.exitCode = 2;
        return;
    }

    let release: () => Promise<void>;

    try {
        release = await lockDir(options.dir);
    } catch (err: any) {
        console.error(err.message);
        process.exitCode = 2;
        return;
    }

    const signals = holdSignals();

    try {
        // Listed under the lock, or files that another run has just moved would be in the list.
        const files = (await lsDir(options.dir, true)).filter((file) => !isLockFile(file) && drain.isReady(file));
        const mailer = createMailer(options.settings, { debug: options.debug, reuse: true });

        try {
            await drainFiles(files.slice(0, options.max), mailer, options, send, drain, signals.requested);
        } finally {
            // An open connection would keep the process alive.
            mailer.transport.close();
        }
    } finally {
        await release();
        signals.restore();
    }
}

async function drainFiles(
    files: string[],
    mailer: Mailer,
    options: hsendDirOptions,
    send: SendFile,
    { sameSender }: DrainOptions,
    stopRequested: () => boolean
) {
    const count = { sent: 0, temporary: 0, permanent: 0, unusable: 0 };

    const summarize = () => {
        const { sent, temporary, permanent, unusable } = count;
        const notTried = files.length - sent - temporary - permanent - unusable;
        const extra = (unusable ? `, ${unusable} unusable` : "") + (notTried ? `, ${notTried} not tried` : "");
        console.log(`${sent} sent, ${temporary} temporary, ${permanent} permanent${extra}`);
    };

    for (const file of files) {
        if (stopRequested()) {
            console.error("Stopped by a signal.");
            process.exitCode = 1;
            break;
        }

        let result: SendResult;

        try {
            result = await send(mailer, file);
        } catch (err: any) {
            // Unreadable, not a queue file, or without a recipient. The others can still go.
            console.error(err.message);
            console.error(`Fail/skip (unusable): ${file}`);
            process.exitCode = 1;
            count.unusable++;
            continue;
        }

        if (!result.sent) {
            process.exitCode = 1;

            if (result.kind === "server" || (result.kind === "lost" && !(await canConnect(mailer)))) {
                console.error("Stopped: the server cannot be used, so the other messages would fail too.");
                break;
            }

            if (result.kind === "sender" && sameSender) {
                console.error("Stopped: the sender was refused, so the other messages would fail too.");
                break;
            }

            // An unsent message must stay, unless the user said where it goes.
            const kind = result.kind === "permanent" || result.kind === "sender" ? "permanent" : "temporary";
            count[kind]++;
            console.error(`Fail/skip (${kind}): ${file}`);

            if (kind === "permanent" && options.failDest && !(await moveInto(file, options.failDest))) {
                console.error(`Could not move file to ${options.failDest}: ${file}`);
            }
            continue;
        }

        count.sent++;
        console.log(`Sent: ${file}`);
        // Moved all the same: another attempt would send a second copy to
        // everyone who has already got it.
        reportRejected(result.rejected);

        if (!(await moveInto(file, options.moveDest))) {
            // Stop here. Whatever broke this move is likely to break the next
            // one too, and every sent-but-unmoved message is a future duplicate.
            console.error(`Sent, but could not move file: ${file}`);
            console.error("Move it by hand before the next run, or it will be sent again.");
            process.exitCode = 1;
            break;
        }
    }

    summarize();
}
