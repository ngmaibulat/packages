import type { Settings } from "./settings.js";

export type smtpAuth = {
    user: string;
    pass: string;
};

export type smtpOptions = {
    host: string;
    port: number;
    /** Encrypted from the first byte. */
    secure: boolean;
    /** STARTTLS, or fail before logging in. */
    requireTLS?: boolean;
    connectionTimeout: number;
    auth?: smtpAuth;
};

/** Every command that sends. */
type sendingOptions = {
    /** Loaded and checked before the command runs. */
    settings: Settings;
    debug?: boolean;
};

export type pingOptions = sendingOptions & {
    sender: string;
    rcpt: string[];
    subject?: string;
    text?: string;
};

export type sendOptions = sendingOptions & {
    sender: string;
    rcpt: string[];
    /** Take the recipients from the message instead of `rcpt`. */
    headerRcpt?: boolean;
    /** "-" for standard input. */
    file: string;
};

export type hsendDirOptions = sendingOptions & {
    dir: string;
    max?: number;
    moveDest: string;
    /** Where messages go that were refused for good. Without it they stay. */
    failDest?: string;
};

export type sendDirOptions = hsendDirOptions & {
    sender: string;
    rcpt: string[];
    /** Take the recipients from each message instead of `rcpt`. */
    headerRcpt?: boolean;
};

export type lsOptions = {
    dir: string;
};

export type viewOptions = {
    file: string;
};

export type genOptions = {
    template: string;
    html?: string;
    json?: string;
    sqlite?: string;
    query?: string;
    out: string;
};

export type genTestOptions = {
    eicar?: boolean;
    gtube?: boolean;
    phishtank?: boolean;
    liveUrls?: boolean;
    malshare?: boolean;
    liveSamples?: boolean;
    count: number;
    sender: string;
    rcpt: string;
    out: string;
};
