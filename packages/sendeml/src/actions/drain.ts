import fs from "node:fs/promises";

import type { Transporter } from "nodemailer";

import { getSmtpTransport, type SendResult } from "../smtp.js";
import { isDir, lsDir, moveInto } from "../utils/dir.js";
import type { hsendDirOptions } from "../types.js";

/** Throws if the file cannot be read. */
export type SendFile = (transport: Transporter, file: string) => Promise<SendResult>;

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

        const failed = await fs.realpath(failDest);

        if (failed === source || failed === sent) {
            return `Fail dir must be neither the dir that is sent nor the move dir: ${failDest}`;
        }
    }

    return null;
}

async function canConnect(transport: Transporter): Promise<boolean> {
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
 * success sets exit code 1, and a wrong directory sets 2. A file that is not
 * `isReady` is left alone and does not count.
 */
export async function drainDir(
    options: hsendDirOptions,
    send: SendFile,
    isReady: (file: string) => boolean = () => true
) {
    const problem = await findDirProblem(options);

    if (problem) {
        console.error(problem);
        process.exitCode = 2;
        return;
    }

    const files = (await lsDir(options.dir, true)).filter(isReady).slice(0, options.max);
    const transport = getSmtpTransport({ debug: options.debug, reuse: true });

    try {
        await drainFiles(files, transport, options, send);
    } finally {
        // An open connection would keep the process alive.
        transport.close();
    }
}

async function drainFiles(files: string[], transport: Transporter, options: hsendDirOptions, send: SendFile) {
    const count = { sent: 0, temporary: 0, permanent: 0, unreadable: 0 };

    const summarize = () => {
        const { sent, temporary, permanent, unreadable } = count;
        const notTried = files.length - sent - temporary - permanent - unreadable;
        const extra = (unreadable ? `, ${unreadable} unreadable` : "") + (notTried ? `, ${notTried} not tried` : "");
        console.log(`${sent} sent, ${temporary} temporary, ${permanent} permanent${extra}`);
    };

    for (const file of files) {
        let result: SendResult;

        try {
            result = await send(transport, file);
        } catch (err: any) {
            // Unreadable, or not a queue file. The others can still go.
            console.error(err.message);
            console.error(`Fail/skip (unreadable): ${file}`);
            process.exitCode = 1;
            count.unreadable++;
            continue;
        }

        if (!result.sent) {
            process.exitCode = 1;

            if (result.kind === "server" || (result.kind === "lost" && !(await canConnect(transport)))) {
                console.error("Stopped: the server cannot be used, so the other messages would fail too.");
                break;
            }

            // An unsent message must stay, unless the user said where it goes.
            const kind = result.kind === "permanent" ? "permanent" : "temporary";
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
