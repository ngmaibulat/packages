import "./env.js";

import fs from "node:fs/promises";
import path from "node:path";

import nodemailer from "nodemailer";

import { simpleParser, type ParsedMail } from "mailparser";
import type { smtpOptions, pingOptions } from "./types.js";
import { isDir } from "./utils/dir.js";
import isFile from "@aibulat/isfile";

import { logger } from "./logger.js";

/** Throws if SMTP_PORT is not a port number. */
export function getSmtpPort(): number {
    const text = process.env.SMTP_PORT?.trim();

    if (!text) {
        return 25;
    }

    const port = Number(text);

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(`SMTP_PORT is not a port number: ${text}`);
    }

    return port;
}

const TLS_MODES = ["implicit", "starttls", "opportunistic"] as const;
type TlsMode = (typeof TLS_MODES)[number];

const THIS_MACHINE = ["localhost", "127.0.0.1", "::1"];

/** SMTP_TLS, or a default that never sends a password unencrypted over a network. */
function getTlsMode(host: string, port: number, login: boolean): TlsMode {
    const text = process.env.SMTP_TLS?.trim();

    if (text) {
        const mode = TLS_MODES.find((item) => item === text);
        if (!mode) {
            throw new Error(`SMTP_TLS must be one of ${TLS_MODES.join(", ")}, not: ${text}`);
        }
        return mode;
    }

    if (port === 465) {
        return "implicit";
    }

    return login && !THIS_MACHINE.includes(host) ? "starttls" : "opportunistic";
}

/** Throws if a setting is wrong. */
export function getSmtpOptions(): smtpOptions {
    const host = process.env.SMTP_HOST || "localhost";
    const port = getSmtpPort();
    const tls = getTlsMode(host, port, Boolean(process.env.SMTP_USER));

    const options: smtpOptions = {
        host,
        port,
        secure: tls === "implicit",
        requireTLS: tls === "starttls",
        connectionTimeout: 10000,
    };

    if (process.env.SMTP_USER) {
        const auth = {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS || "",
        };
        options.auth = auth;
    }

    return options;
}

/** With `debug`, nodemailer prints the SMTP conversation (passwords masked). */
export function getSmtpTransport(debug: boolean = false) {
    const options = getSmtpOptions();
    const transport = nodemailer.createTransport({ ...options, debug, logger: debug });
    return transport;
}

export type SendSettings = {
    /** Named in error messages. */
    filename?: string;
    debug?: boolean;
};

/** One line that says what went wrong, whichever way nodemailer reports it. */
export function describeSmtpError(err: any): string {
    // The server's answer to STARTTLS, or the lack of an offer, reads as a riddle.
    if (err.code === "ETLS" && err.command === "STARTTLS") {
        return (
            `The server did not start encryption, so nothing was sent: ${err.message}. ` +
            "SMTP_TLS=opportunistic would send without it, any password included."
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
 * `eml` should be a Buffer. A message may be in any charset, and turning its
 * bytes into a string replaces every one that is not valid UTF-8.
 *
 * @returns false if nobody got the message. If only some recipients were
 * refused the message has been sent, so the answer is true and `onRejected`
 * names the others.
 */
export async function sendEml(
    eml: Buffer | string,
    from: string,
    to: string[],
    settings: SendSettings = {},
    onRejected?: (rcpts: string[]) => void
): Promise<boolean> {
    const message = { envelope: { from, to }, raw: eml };

    try {
        const transport = getSmtpTransport(settings.debug);
        const res = await transport.sendMail(message);
        logger.info(res);

        const rejected = (res.rejected ?? []).map(String);
        if (rejected.length > 0) {
            onRejected?.(rejected);
        }

        return true;
    } catch (err: any) {
        const reason = describeSmtpError(err);
        const subject = [settings.filename, from, to.join(",")].filter(Boolean).join(" ");
        logger.error(`${reason} (${subject})`);
        console.error(reason);
        return false;
    }
}

export async function sendEmlFile(filename: string, from: string, to: string[], debug: boolean = false) {
    const raw = await fs.readFile(filename);
    return sendEml(raw, from, to, { filename, debug });
}

export async function smtpPing(options: pingOptions) {
    const envelope = {
        from: options.sender,
        to: [options.rcpt],
    };
    const raw = `From: ${options.sender}
To: ${options.rcpt}
Subject: ${options.subject}

${options.text}
`;
    const message = { envelope, raw };

    // send email
    const transport = getSmtpTransport(options.debug);
    const res = await transport.sendMail(message);
    return res;
}

export async function parseEml(filename: string): Promise<ParsedMail> {
    const emlContents = await fs.readFile(filename);
    const res = simpleParser(emlContents);
    return res;
}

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

        if (pathIsFile) {
            const data = await parseEml(realPath);
            if (data.from) {
                arr.push(data);
            }
        }
    }

    return arr;
}
