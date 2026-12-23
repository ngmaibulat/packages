import fs from "node:fs/promises";

import { sendEml } from "../smtp.js";
import { drainDir } from "./drain.js";

import type { sendDirOptions } from "../types.js";

export async function actionSendDir(options: sendDirOptions) {
    await drainDir(options, async (transport, file) =>
        sendEml(transport, await fs.readFile(file), options.sender, options.rcpt, file)
    );
}
