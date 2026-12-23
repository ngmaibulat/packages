import fs from "node:fs/promises";
import path from "node:path";

import { isDir } from "./dir.js";

/** Throws unless `dir` is an empty directory, so that old files are not sent again. */
export async function checkOutDir(dir: string) {
    if (!(await isDir(dir))) {
        throw new Error(`Directory does not exist: ${dir}`);
    }

    if ((await fs.readdir(dir)).length > 0) {
        throw new Error(`Directory is not empty: ${dir}`);
    }
}

/** Write 0001.eml, 0002.eml and so on, never replacing a file. */
export async function writeMessages(dir: string, messages: Buffer[], mode = 0o666) {
    const width = Math.max(4, String(messages.length).length);

    for (const [index, eml] of messages.entries()) {
        const name = `${String(index + 1).padStart(width, "0")}.eml`;
        await fs.writeFile(path.join(dir, name), eml, { flag: "wx", mode });
    }

    console.log(`${messages.length} written to ${dir}`);
}
