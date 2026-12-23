import fs from "node:fs/promises";

import { compose } from "../template/compose.js";
import { readJsonRows, readSqliteRows, type Row } from "../template/rows.js";
import { compileTemplate } from "../template/template.js";
import { checkOutDir, writeMessages } from "../utils/outdir.js";

import type { genOptions } from "../types.js";

async function readRows({ json, sqlite, query }: genOptions): Promise<Row[]> {
    if ((json === undefined) === (sqlite === undefined)) {
        throw new Error("Give either --json, or --sqlite with --query");
    }
    if ((sqlite === undefined) !== (query === undefined)) {
        throw new Error("--sqlite and --query belong together");
    }

    const rows = json === undefined ? await readSqliteRows(sqlite!, query!) : readJsonRows(json);

    if (rows.length === 0) {
        throw new Error("There are no rows, so there is nothing to write");
    }

    return rows;
}

/** All messages, or an error: one bad row must not leave half of them behind. */
async function build(options: genOptions): Promise<Buffer[]> {
    await checkOutDir(options.out);

    const text = await fs.readFile(options.template, "utf8");
    const html = options.html === undefined ? undefined : await fs.readFile(options.html, "utf8");
    const toMessage = compileTemplate(text, html);
    const messages = (await readRows(options)).map(toMessage);

    return Promise.all(messages.map(compose));
}

export async function actionGen(options: genOptions) {
    let messages: Buffer[];

    try {
        messages = await build(options);
    } catch (err: any) {
        console.error(err.message);
        process.exitCode = 2;
        return;
    }

    await writeMessages(options.out, messages);
}
