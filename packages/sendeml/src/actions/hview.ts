import { inspect } from "node:util";

import isFile from "@aibulat/isfile";

import { readHQueueFile } from "../haraka/hqueue.js";
import { printable } from "../utils/printable.js";

import type { viewOptions } from "../types.js";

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
