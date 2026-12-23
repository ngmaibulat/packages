import path from "node:path";

import { sendEml } from "../smtp.js";
import { readHQueueFile } from "../haraka/hqueue.js";
import { drainDir } from "./drain.js";

import type { SendResult } from "./drain.js";
import type { hsendDirOptions } from "../types.js";

/** Haraka writes under this name and renames the file once it is complete. */
function isComplete(file: string): boolean {
    return !path.basename(file).startsWith("__tmp__");
}

export async function actionHSendDir(options: hsendDirOptions) {
    const send = async (file: string): Promise<SendResult> => {
        const item = readHQueueFile(file);
        const rejected: string[] = [];
        const settings = { filename: file, debug: options.debug };
        const sent = await sendEml(item.eml, item.sender, item.recipients, settings, (rcpts) =>
            rejected.push(...rcpts)
        );
        return { sent, rejected };
    };

    await drainDir(options, send, isComplete);
}
