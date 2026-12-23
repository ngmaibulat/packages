import fs from "node:fs/promises";

import { sendEml } from "../smtp.js";
import { drainDir } from "./drain.js";

import type { sendDirOptions } from "../types.js";

export async function actionSendDir(options: sendDirOptions) {
    await drainDir(options, async (mailer, file) =>
        sendEml(mailer, await fs.readFile(file), options.sender, options.rcpt, file)
    );
}
