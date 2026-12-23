import { tableEmails } from "../table.js";
import { parseEmlDir } from "../smtp.js";
import { isDir } from "../utils/dir.js";

import type { lsOptions } from "../types.js";

export async function actionLs(options: lsOptions) {
    if (!(await isDir(options.dir))) {
        console.error(`Directory does not exist: ${options.dir}`);
        process.exitCode = 2;
        return;
    }

    const data = await parseEmlDir(options.dir);
    const output = tableEmails(data);
    console.log(output);
}
