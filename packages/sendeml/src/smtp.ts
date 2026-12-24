import fs from "node:fs/promises";
import path from "node:path";

import nodemailer, { type Transporter } from "nodemailer";

import { simpleParser, type ParsedMail } from "mailparser";
import { isSignedBy } from "./message.js";
import type { Dkim, Settings } from "./settings.js";
import type { smtpOptions, pingOptions } from "./types.js";
import { isDir, isHidden } from "./utils/dir.js";
import isFile from "@aibulat/isfile";

import { classify, type FailureKind } from "./failure.js";
import { logger } from "./logger.js";

export function getSmtpOptions({ host, port, tls, auth }: Settings): smtpOptions {
    return {
        host,
        port,
        secure: tls === "implicit",
        requireTLS: tls === "starttls",
        connectionTimeout: 10000,
        ...(auth && { auth }),
    };
}

/** A connection to the server of `settings`, and what is done to each message. */
export type Mailer = {
    transport: Transporter;
    dkim?: Dkim;
};

type MailerOptions = {
    /** Print the SMTP conversation, passwords masked. */
    debug?: boolean;
    /** Keep one connection open for all messages, which also keeps their order. */
    reuse?: boolean;
};

export function createMailer(settings: Settings, { debug = false, reuse = false }: MailerOptions = {}): Mailer {
    const { dkim } = settings;
    const options = { ...getSmtpOptions(settings), debug, logger: debug };

    if (!reuse) {
        return { transport: nodemailer.createTransport(options), dkim };
    }

    // nodemailer tries a message again only if the connection closed before any
    // of it was sent. Once is enough for a server that hung up while idle.
    return {
        transport: nodemailer.createTransport({ ...options, pool: true, maxConnections: 1, maxRequeues: 1 }),
        dkim,
    };
}

/** Throws what nodemailer throws. */
function deliver({ transport, dkim }: Mailer, raw: Buffer, from: string, to: string[]) {
    // A queued message may well have our signature already.
    const sign = dkim && !isSignedBy(raw, dkim.domain);

    return transport.sendMail({
        envelope: { from, to },
        raw,
        ...(sign && { dkim: { domainName: dkim.domain, keySelector: dkim.selector, privateKey: dkim.key } }),
    });
}

export type SendResult =
    /** `rejected`: recipients the server refused although it took the message for others. */
    { sent: true; rejected: string[] } | { sent: false; kind: FailureKind };

/** One line that says what went wrong, whichever way nodemailer reports it. */
export function describeSmtpError(err: any): string {
    // The server's answer to STARTTLS, or the lack of an offer, reads as a riddle.
    if (err.code === "ETLS" && err.command === "STARTTLS") {
        return (
            `The server did not start encryption, so nothing was sent: ${err.message}. ` +
            "SMTP_TLS=opportunistic, or tls in a profile, would send without it, any password included."
        );
    }

    if (err.code === "ESOCKET" || err.code === "ECONNECTION" || err.code === "EDNS") {
        return `SMTP connection error: ${err.message}`;
    }

    return [err.command, err.message].filter(Boolean).join(": ");
}

/**
 * Send one message. The reason for a failure goes to stderr and to the log.
 *
 * `eml` is a Buffer because a message may be in any charset, and turning its
 * bytes into a string replaces every one that is not valid UTF-8.
 *
 * `name` stands for the message in the log.
 */
export async function sendEml(
    mailer: Mailer,
    eml: Buffer,
    from: string,
    to: string[],
    name: string
): Promise<SendResult> {
    try {
        const res = await deliver(mailer, eml, from, to);
        logger.info(res);
        return { sent: true, rejected: (res.rejected ?? []).map(String) };
    } catch (err: any) {
        const reason = describeSmtpError(err);
        logger.error(`${reason} (${[name, from, to.join(",")].join(" ")})`);
        console.error(reason);
        return { sent: false, kind: classify(err) };
    }
}

export async function smtpPing(options: pingOptions) {
    const raw = `From: ${options.sender}
To: ${options.rcpt.join(", ")}
Subject: ${options.subject}

${options.text}
`;
    const mailer = createMailer(options.settings, { debug: options.debug });
    return deliver(mailer, Buffer.from(raw), options.sender, options.rcpt);
}

export async function parseEml(filename: string): Promise<ParsedMail> {
    const emlContents = await fs.readFile(filename);
    const res = simpleParser(emlContents);
    return res;
}

/** Every message that `senddir` would send, one without a From included. */
export async function parseEmlDir(dirname: string) {
    if (!dirname) {
        throw new Error(`Invalid dirname argument`);
    }

    if (typeof dirname != "string") {
        throw new Error(`Invalid dirname argument`);
    }

    if (!(await isDir(dirname))) {
        throw new Error(`Directory does not exist: ${dirname}`);
    }

    const arr = [];
    const files = await fs.readdir(dirname);

    for (const file of files) {
        const realPath = path.resolve(dirname, file);
        const pathIsFile = await isFile(realPath);

        if (pathIsFile && !isHidden(realPath)) {
            arr.push(await parseEml(realPath));
        }
    }

    return arr;
}
