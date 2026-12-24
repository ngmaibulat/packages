import fs from "node:fs/promises";
import { domainToASCII } from "node:url";
import { format } from "node:util";

import nodemailer, { type Transporter } from "nodemailer";

import { simpleParser, type ParsedMail } from "mailparser";
import { isSignedBy } from "./message.js";
import type { Dkim, Settings } from "./settings.js";
import type { smtpOptions, pingOptions } from "./types.js";
import { isDir, isHidden, lsDir } from "./utils/dir.js";
import { oneLine, printableLine } from "./utils/printable.js";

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

/** Prints the conversation as nodemailer would, but the server's part cannot control the terminal. */
function print(entry: { tnx?: string } | undefined, message: string, ...args: unknown[]) {
    const prefix = { server: "S: ", client: "C: " }[entry?.tnx ?? ""] ?? "";
    const time = new Date().toISOString().slice(0, 19).replace("T", " ");

    for (const line of format(message, ...args).split(/\r?\n/)) {
        console.log(`[${time}] ${prefix}${printableLine(line)}`);
    }
}

const debugLogger = { trace: print, debug: print, info: print, warn: print, error: print, fatal: print };

export function createMailer(settings: Settings, { debug = false, reuse = false }: MailerOptions = {}): Mailer {
    const { dkim } = settings;
    const options = { ...getSmtpOptions(settings), debug, logger: debug && debugLogger };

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

/**
 * As an object nodemailer takes the address as it is, and adds quotes where they
 * are missing. It would parse a string, and `john doe@x.com` becomes `doe@x.com`.
 */
function envelopeAddress(address: string) {
    return { name: "", address };
}

/** Throws what nodemailer throws. */
function deliver({ transport, dkim }: Mailer, raw: Buffer, from: string, to: string[]) {
    // A queued message may well have our signature already.
    const sign = dkim && !isSignedBy(raw, dkim.domain);

    return transport.sendMail({
        // "" is the empty sender of a bounce.
        envelope: { from: from && envelopeAddress(from), to: to.map(envelopeAddress) },
        raw,
        ...(sign && { dkim: { domainName: dkim.domain, keySelector: dkim.selector, privateKey: dkim.key } }),
    });
}

export type SendResult =
    /** `rejected`: recipients the server refused although it took the message for others. */
    { sent: true; rejected: string[] } | { sent: false; kind: FailureKind };

/** The same for all ways to write an address that nodemailer may turn into each other. */
function addressKey(address: string): string {
    const at = address.lastIndexOf("@") + 1;
    const domain = address.slice(at);
    return address.slice(0, at).replace(/["\\]/g, "") + (domainToASCII(domain) || domain.toLowerCase());
}

/** The recipients who did not get it, those that nodemailer left out without a word included. */
export function findRejected(to: string[], res: { accepted?: unknown[]; rejected?: unknown[] }): string[] {
    const rejected = (res.rejected ?? []).map(String);
    const known = new Set([...(res.accepted ?? []).map(String), ...rejected].map(addressKey));
    return [...rejected, ...to.filter((address) => !known.has(addressKey(address)))];
}

/** One line that says what went wrong, whichever way nodemailer reports it. */
export function describeSmtpError(err: any): string {
    return oneLine(describe(err));
}

function describe(err: any): string {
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
        return { sent: true, rejected: findRejected(to, res) };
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

/**
 * Every message that `senddir` would send, one without a From included. One that
 * cannot be read goes to `onError`.
 */
export async function parseEmlDir(dirname: string, onError: (file: string, err: Error) => void) {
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

    for (const file of await lsDir(dirname, true)) {
        if (!isHidden(file)) {
            try {
                arr.push(await parseEml(file));
            } catch (err: any) {
                onError(file, err);
            }
        }
    }

    return arr;
}
