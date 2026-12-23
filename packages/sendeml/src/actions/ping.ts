import { describeSmtpError, smtpPing } from "../smtp.js";

import type { pingOptions } from "../types.js";

export async function actionPing(options: pingOptions) {
    try {
        console.log(await smtpPing(options));
    } catch (err: any) {
        console.error(describeSmtpError(err));
        process.exitCode = 1;
    }
}
