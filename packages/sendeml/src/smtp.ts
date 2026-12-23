import fs from "node:fs/promises";
import path from "node:path";

import dotenv from "dotenv";
import nodemailer from "nodemailer";

import { simpleParser, type ParsedMail } from "mailparser";
import type { smtpOptions, pingOptions } from "./types.js";
import { isDir } from "./utils/dir.js";
import isFile from "@aibulat/isfile";

import { logger } from "./logger.js";

dotenv.config({ quiet: true });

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

export function getSmtpOptions() {
    //type smtpOptions
    const options: smtpOptions = {
        host: process.env.SMTP_HOST || "localhost",
        port: getSmtpPort(),
        secure: false,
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
function describeSmtpError(err: any): string {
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
