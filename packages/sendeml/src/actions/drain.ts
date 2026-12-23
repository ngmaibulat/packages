import fs from "node:fs/promises";

import { isDir, lsDir, moveInto } from "../utils/dir.js";
import type { hsendDirOptions } from "../types.js";

export type SendResult = {
    sent: boolean;
    /** Recipients the server refused although it took the message for others. */
    rejected: string[];
};

/**
 * Send every file in `options.dir`, moving each one to `options.moveDest` once
 * the server has accepted it. Anything short of complete success sets exit
 * code 1, and a missing directory sets 2. A file that is not `isReady` is left
 * alone and does not count.
 */
export async function drainDir(
    options: hsendDirOptions,
    send: (file: string) => Promise<SendResult>,
    isReady: (file: string) => boolean = () => true
) {
    if (!(await isDir(options.dir))) {
        console.error(`Dir not found: ${options.dir}`);
        process.exitCode = 2;
        return;
    }

    // Checked before anything is sent: a message that is sent but cannot be
    // moved stays where it is, and the next run would send it again.
    if (!(await isDir(options.moveDest))) {
        console.error(`Move dir not found: ${options.moveDest}`);
        process.exitCode = 2;
        return;
    }

    // Everything would stay in the queue and be sent again by the next run.
    if ((await fs.realpath(options.dir)) === (await fs.realpath(options.moveDest))) {
        console.error(`Move dir must not be the dir that is sent: ${options.moveDest}`);
        process.exitCode = 2;
        return;
    }

    const files = (await lsDir(options.dir, true)).filter(isReady);

    for (const file of files.slice(0, options.max)) {
        let result: SendResult;

        try {
            result = await send(file);
        } catch (err: any) {
            // Unreadable, or not a queue file. The others can still go.
            console.error(err.message);
            result = { sent: false, rejected: [] };
        }

        // An unsent message must stay: moving it would lose it.
        if (!result.sent) {
            console.error(`Fail/skip: ${file}`);
            process.exitCode = 1;
            continue;
        }

        console.log(`Sent: ${file}`);

        if (result.rejected.length > 0) {
            // Moved all the same: another attempt would send a second copy to
            // everyone who has already got it.
            console.error(`Refused for: ${result.rejected.join(", ")}`);
            process.exitCode = 1;
        }

        if (!(await moveInto(file, options.moveDest))) {
            // Stop here. Whatever broke this move is likely to break the next
            // one too, and every sent-but-unmoved message is a future duplicate.
            console.error(`Sent, but could not move file: ${file}`);
            console.error("Move it by hand before the next run, or it will be sent again.");
            process.exitCode = 1;
            return;
        }
    }
}
