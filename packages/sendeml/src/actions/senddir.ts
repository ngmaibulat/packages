import { sendEmlFile } from "../smtp.js";
import { drainDir } from "./drain.js";

import type { sendDirOptions } from "../types.js";

export async function actionSendDir(options: sendDirOptions) {
    await drainDir(options, async (file) => ({
        sent: await sendEmlFile(file, options.sender, [options.rcpt], options.debug),
        // There is one recipient, so a refusal is a failure to send.
        rejected: [],
    }));
}
