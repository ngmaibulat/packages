import isFile from "@aibulat/isfile";

import { readHQueueFile } from "../haraka/hqueue.js";

import type { viewOptions } from "../types.js";

export async function actionHView(options: viewOptions) {
    const found = await isFile(options.file);

    if (!found) {
        console.error(`File not found: ${options.file}`);
        process.exit(2);
    }

    const res = readHQueueFile(options.file);
    // Text for the screen only. Sending uses the bytes.
    console.log({ ...res, eml: res.eml.toString() });
}
