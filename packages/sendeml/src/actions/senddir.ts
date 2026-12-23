import fs from "node:fs/promises";

import { takeRecipients } from "../message.js";
import { sendEml } from "../smtp.js";
import { drainDir } from "./drain.js";

import type { sendDirOptions } from "../types.js";

export async function actionSendDir(options: sendDirOptions) {
    await drainDir(options, async (mailer, file) => {
        const raw = await fs.readFile(file);
        const { eml, rcpt } = options.headerRcpt ? takeRecipients(raw) : { eml: raw, rcpt: options.rcpt };
        return sendEml(mailer, eml, options.sender, rcpt, file);
    });
}
