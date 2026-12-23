import fs from "node:fs/promises";
import path from "node:path";

import { takeRecipients } from "../message.js";
import { sendEml } from "../smtp.js";
import { drainDir, type SendFile } from "./drain.js";

import type { sendDirOptions } from "../types.js";

/** .gitkeep, .DS_Store, the swap file of an editor. */
function isHidden(file: string): boolean {
    return path.basename(file).startsWith(".");
}

export async function actionSendDir(options: sendDirOptions) {
    const send: SendFile = async (mailer, file) => {
        const raw = await fs.readFile(file);

        if (raw.length === 0) {
            throw new Error("The file is empty");
        }

        const { eml, rcpt } = options.headerRcpt ? takeRecipients(raw) : { eml: raw, rcpt: options.rcpt };
        return sendEml(mailer, eml, options.sender, rcpt, file);
    };

    await drainDir(options, send, { isReady: (file) => !isHidden(file), sameSender: true });
}
