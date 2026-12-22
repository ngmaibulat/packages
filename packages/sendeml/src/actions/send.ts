import isFile from "@aibulat/isfile";
import { sendEmlFile } from "../smtp.js";
import type { sendOptions } from "../types.js";

export async function actionSend(options: sendOptions) {
    const fileFound = await isFile(options.file);

    if (!fileFound) {
        console.error(`File not found: ${options.file}`);
        process.exitCode = 2;
        return;
    }

    const sent = await sendEmlFile(options.file, options.sender, [options.rcpt], options.debug);

    if (sent) {
        console.log(`Sent: ${options.file}`);
    } else {
        console.error(`Not sent: ${options.file}`);
        process.exitCode = 1;
    }
}
