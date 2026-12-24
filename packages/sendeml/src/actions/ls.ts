import { tableEmails } from "../table.js";
import { parseEmlDir } from "../smtp.js";
import { isDir } from "../utils/dir.js";
import { oneLine } from "../utils/printable.js";

import type { lsOptions } from "../types.js";

export async function actionLs(options: lsOptions) {
    try {
        if (!(await isDir(options.dir))) {
            throw new Error(`Directory does not exist: ${options.dir}`);
        }

        const data = await parseEmlDir(options.dir, (file, err) => {
            console.error(oneLine(`Cannot read ${file}: ${err.message}`));
            process.exitCode = 1;
        });
        console.log(tableEmails(data));
    } catch (err: any) {
        console.error(oneLine(err.message));
        process.exitCode = 2;
    }
}
