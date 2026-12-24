import fs from "node:fs/promises";
import { buffer } from "node:stream/consumers";

import isFile from "@aibulat/isfile";

import { takeRecipients } from "../message.js";
import { createMailer, sendEml } from "../smtp.js";
import { oneLine } from "../utils/printable.js";
import { reportRejected } from "./drain.js";

import type { sendOptions } from "../types.js";

/** The bytes to send. Throws if there are none. */
async function readMessage(file: string): Promise<Buffer> {
    if (file !== "-") {
        if (!(await isFile(file))) {
            throw new Error(`File not found: ${file}`);
        }

        const eml = await fs.readFile(file);

        if (eml.length === 0) {
            throw new Error(`The file is empty: ${file}`);
        }

        return eml;
    }

    if (process.stdin.isTTY) {
        throw new Error("Standard input is a terminal. Pipe a message in: sendeml send -f - < message.eml");
    }

    const eml = await buffer(process.stdin);

    if (eml.length === 0) {
        throw new Error("Standard input is empty.");
    }

    return eml;
}

export async function actionSend(options: sendOptions) {
    let message: { eml: Buffer; rcpt: string[] };

    try {
        const eml = await readMessage(options.file);
        message = options.headerRcpt ? takeRecipients(eml) : { eml, rcpt: options.rcpt };
    } catch (err: any) {
        console.error(oneLine(err.message));
        process.exitCode = 2;
        return;
    }

    const name = options.file === "-" ? "standard input" : options.file;
    const mailer = createMailer(options.settings, { debug: options.debug });
    const result = await sendEml(mailer, message.eml, options.sender, message.rcpt, name);

    if (result.sent) {
        console.log(`Sent: ${name}`);
        reportRejected(result.rejected);
    } else {
        console.error(`Not sent: ${name}`);
        process.exitCode = 1;
    }
}
