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

export type pingOptions = {
    sender: string;
    rcpt: string;
    subject?: string;
    text?: string;
    debug?: boolean;
};

export type sendOptions = {
    sender: string;
    rcpt: string;
    file: string;
    debug?: boolean;
};

export type hsendDirOptions = {
    dir: string;
    max?: number;
    moveDest: string;
    debug?: boolean;
};

export type sendDirOptions = hsendDirOptions & {
    sender: string;
    rcpt: string;
};

export type lsOptions = {
    dir: string;
};

export type viewOptions = {
    file: string;
};
