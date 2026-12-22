import nodemailer from 'nodemailer'
import type { Logger } from 'nodemailer/lib/shared'

import { getSmtpPort } from './config.js'
import type { SendMail } from './lib.js'

/** Sends through the server named by SMTP_*. A failure is reported and not thrown. */
export function createMailer(logger: Logger, env = process.env): SendMail {
    const transport = nodemailer.createTransport({
        host: env.SMTP_HOST || 'localhost',
        port: getSmtpPort(env),
        secure: false,
        connectionTimeout: 10000,
        logger,
        debug: true,
        ...(env.SMTP_USER && {
            auth: { user: env.SMTP_USER, pass: env.SMTP_PASS || '' },
        }),
    })

    return async (eml, from, to) => {
        try {
            const { rejected } = await transport.sendMail({ envelope: { from, to }, raw: eml })

            if (rejected.length) {
                console.error(`Email not accepted for: ${rejected.join(', ')}`)
            }

            return true
        } catch (err: any) {
            console.error(`Email could not be sent: ${err.message}`)
            return false
        }
    }
}
