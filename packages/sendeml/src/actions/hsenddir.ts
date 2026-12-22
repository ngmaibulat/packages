import { sendEml } from "../smtp.js";
import { readHQueueFile } from "../haraka/hqueue.js";
import { drainDir } from "./drain.js";

import type { hsendDirOptions } from "../types.js";

export async function actionHSendDir(options: hsendDirOptions) {
    await drainDir(options, async (file) => {
        const item = readHQueueFile(file);
        const rejected: string[] = [];
        const settings = { filename: file, debug: options.debug };
        const sent = await sendEml(item.eml, item.sender, item.recipients, settings, (rcpts) =>
            rejected.push(...rcpts)
        );
        return { sent, rejected };
    });
}
