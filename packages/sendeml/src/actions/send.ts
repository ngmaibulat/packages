import fs from "node:fs/promises";
import { buffer } from "node:stream/consumers";

import isFile from "@aibulat/isfile";

import { takeRecipients } from "../message.js";
import { createMailer, sendEml } from "../smtp.js";
import { reportRejected } from "./drain.js";

import type { sendOptions } from "../types.js";

/** The bytes to send, or null after saying why there are none. */
async function readMessage(file: string): Promise<Buffer | null> {
    if (file !== "-") {
        if (await isFile(file)) {
            const eml = await fs.readFile(file);

            if (eml.length === 0) {
                console.error(`The file is empty: ${file}`);
                return null;
            }

            return eml;
        }
        console.error(`File not found: ${file}`);
        return null;
    }

    if (process.stdin.isTTY) {
        console.error("Standard input is a terminal. Pipe a message in: sendeml send -f - < message.eml");
        return null;
    }

    const eml = await buffer(process.stdin);

    if (eml.length === 0) {
        console.error("Standard input is empty.");
        return null;
    }

    return eml;
}

export async function actionSend(options: sendOptions) {
    let eml = await readMessage(options.file);
    let { rcpt } = options;

    if (!eml) {
        process.exitCode = 2;
        return;
    }

    if (options.headerRcpt) {
        try {
            ({ eml, rcpt } = takeRecipients(eml));
        } catch (err: any) {
            console.error(err.message);
            process.exitCode = 2;
            return;
        }
    }

    const name = options.file === "-" ? "standard input" : options.file;
    const mailer = createMailer(options.settings, { debug: options.debug });
    const result = await sendEml(mailer, eml, options.sender, rcpt, name);

    if (result.sent) {
        console.log(`Sent: ${name}`);
        reportRejected(result.rejected);
    } else {
        console.error(`Not sent: ${name}`);
        process.exitCode = 1;
    }
}
