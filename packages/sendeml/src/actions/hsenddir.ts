import path from "node:path";
import { isDir, lsDir, moveFile } from "../utils/dir.js";

import { sendEml } from "../smtp.js";

import { readHQueueFile } from "../haraka/hqueue.js";

import type { pingOptions, sendOptions, lsOptions, sendDirOptions, viewOptions } from "../types.js";

export async function actionHSendDir(options: sendDirOptions) {
    const dirFound = await isDir(options.dir);

    if (!dirFound) {
        console.error(`Dir not found: ${options.dir}`);
        process.exit(1);
    }

    // Checked before anything is sent: a message that is sent but cannot be
    // moved stays in the queue, and the next run would send it again.
    const moveDirFound = await isDir(options.moveDest);

    if (!moveDirFound) {
        console.error(`Move dir not found: ${options.moveDest}`);
        process.exit(1);
    }

    const files = await lsDir(options.dir, true);

    let filesToProcess = [];

    if (options.max) {
        filesToProcess = files.slice(0, options.max);
    } else {
        filesToProcess = files;
    }

    // console.log(files);
    // console.log(filesToProcess);

    for (const item of filesToProcess) {
        const res = readHQueueFile(item);
        const sent = await sendEml(res.eml, res.sender, res.recipients);

        // An unsent message must stay in the queue: moving it would lose it.
        if (!sent) {
            console.error(`Fail/skip: ${item}`);
            process.exitCode = 1;
            continue;
        }

        console.log(`Sent: ${item}`);

        const basename = path.basename(item);
        const newPath = path.resolve(options.moveDest, basename);

        const moved = await moveFile(item, newPath);

        if (!moved) {
            // Stop here. Whatever broke this move is likely to break the next
            // one too, and every sent-but-unmoved message is a future duplicate.
            console.error(`Sent, but could not move file: ${item}`);
            console.error("Move it by hand before the next run, or it will be sent again.");
            process.exitCode = 1;
            return;
        }
    }
}
