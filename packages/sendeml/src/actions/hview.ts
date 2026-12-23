import { inspect } from "node:util";

import isFile from "@aibulat/isfile";

import { readHQueueFile } from "../haraka/hqueue.js";

import type { viewOptions } from "../types.js";

/** A message from a stranger must not be able to control the terminal. */
function printable(text: string): string {
    return text
        .replace(/\r\n/g, "\n")
        .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, (c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, "0")}`);
}

export async function actionHView(options: viewOptions) {
    const found = await isFile(options.file);

    if (!found) {
        console.error(`File not found: ${options.file}`);
        process.exit(2);
    }

    const { eml, ...envelope } = readHQueueFile(options.file);
    // console.log would cut long lists.
    console.log(inspect(envelope, { depth: null, maxArrayLength: null, colors: process.stdout.isTTY }));
    // Text for the screen only. Sending uses the bytes.
    console.log(`\n${printable(eml.toString())}`);
}
