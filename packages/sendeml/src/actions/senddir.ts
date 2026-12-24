import fs from "node:fs/promises";

import { takeRecipients } from "../message.js";
import { sendEml } from "../smtp.js";
import { isHidden } from "../utils/dir.js";
import { drainDir, type SendFile } from "./drain.js";

import type { sendDirOptions } from "../types.js";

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
