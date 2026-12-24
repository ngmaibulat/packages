import { describeSmtpError, findRejected, smtpPing } from "../smtp.js";
import { reportRejected } from "./drain.js";

import type { pingOptions } from "../types.js";

export async function actionPing(options: pingOptions) {
    try {
        const res = await smtpPing(options);
        console.log(res);
        reportRejected(findRejected(options.rcpt, res));
    } catch (err: any) {
        console.error(describeSmtpError(err));
        process.exitCode = 1;
    }
}
