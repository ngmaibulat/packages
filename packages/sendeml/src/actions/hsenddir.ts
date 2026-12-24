import path from "node:path";

import { sendEml } from "../smtp.js";
import { readHQueueFile } from "../haraka/hqueue.js";
import { drainDir, type SendFile } from "./drain.js";

import type { hsendDirOptions } from "../types.js";

/** Haraka writes under this name and renames the file once it is complete. */
function isComplete(file: string): boolean {
    return !path.basename(file).startsWith("__tmp__");
}

export async function actionHSendDir(options: hsendDirOptions) {
    const send: SendFile = async (mailer, file) => {
        const item = readHQueueFile(file);

        // Haraka never queues one, so the file was cut off.
        if (item.eml.length === 0) {
            throw new Error("The message is empty");
        }

        return sendEml(mailer, item.eml, item.sender, item.recipients, file);
    };

    await drainDir(options, send, { isReady: isComplete });
}
