import "./env.js";

import { createPrivateKey } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TLS_MODES = ["implicit", "starttls", "opportunistic"] as const;
type TlsMode = (typeof TLS_MODES)[number];

export type Dkim = {
    domain: string;
    selector: string;
    /** The private key itself, in PEM. */
    key: string;
};

export type Settings = {
    host: string;
    port: number;
    tls: TlsMode;
    auth?: { user: string; pass: string };
    dkim?: Dkim;
};

const KEYS = ["host", "port", "tls", "user", "pass", "dkimDomain", "dkimSelector", "dkimKey"] as const;
type Key = (typeof KEYS)[number];

/** As written by the user. An empty value counts as none. */
type Raw = {
    values: Partial<Record<Key, string>>;
    /** What the user calls each setting, for error messages. */
    names: Record<Key, string>;
    /** Where a relative path to the DKIM key starts. */
    dir: string;
};

const ENV_NAMES: Record<Key, string> = {
    host: "SMTP_HOST",
    port: "SMTP_PORT",
    tls: "SMTP_TLS",
    user: "SMTP_USER",
    pass: "SMTP_PASS",
    dkimDomain: "DKIM_DOMAIN",
    dkimSelector: "DKIM_SELECTOR",
    dkimKey: "DKIM_KEY",
};

function fromEnv(): Raw {
    const values: Raw["values"] = {};

    for (const key of KEYS) {
        const text = process.env[ENV_NAMES[key]];
        // A password may start or end with a space.
        values[key] = key === "pass" ? text : text?.trim();
    }

    return { values, names: ENV_NAMES, dir: process.cwd() };
}

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Throws for a key that is not in `types`, or a value of another type. */
function checkTypes(value: unknown, types: Record<string, string>, where: string): Record<string, any> {
    if (!isObject(value)) {
        throw new Error(`${where} is not an object`);
    }

    for (const [key, item] of Object.entries(value)) {
        if (!Object.hasOwn(types, key)) {
            throw new Error(`${where} has an unknown key: ${key}. Known: ${Object.keys(types).join(", ")}`);
        }
        // The value is left out, because it may be a password.
        if (types[key] === "object" ? !isObject(item) : typeof item !== types[key]) {
            throw new Error(`${where}: ${key} must be of type ${types[key]}`);
        }
    }

    return value;
}

function readProfileFile(file: string): Record<string, any> {
    let text: string;

    try {
        text = fs.readFileSync(file, "utf8");
        if (fs.statSync(file).mode & 0o044) {
            console.error(`Warning: other users can read ${file}. Run: chmod 600 ${file}`);
        }
    } catch (err: any) {
        throw new Error(`Cannot read the profiles: ${err.message}`);
    }

    let data: unknown;

    try {
        data = JSON.parse(text);
    } catch {
        // The parser's own message quotes the text around the mistake.
        throw new Error(`Not valid JSON: ${file}`);
    }

    return checkTypes(data, { profiles: "object" }, file).profiles ?? {};
}

function fromProfile(name: string): Raw {
    const file = path.join(os.homedir(), ".sendeml.json");
    const profiles = readProfileFile(file);

    if (!Object.hasOwn(profiles, name)) {
        const known = Object.keys(profiles).join(", ") || "none";
        throw new Error(`No profile "${name}" in ${file}. Profiles: ${known}`);
    }

    const where = `Profile "${name}"`;
    const types = { host: "string", port: "number", tls: "string", user: "string", pass: "string", dkim: "object" };
    const profile = checkTypes(profiles[name], types, where);
    const dkim = checkTypes(
        profile.dkim ?? {},
        { domain: "string", selector: "string", key: "string" },
        `${where}, dkim`
    );

    if (!profile.host) {
        throw new Error(`${where} has no host`);
    }

    const names = Object.fromEntries(
        KEYS.map((key) => [key, `${where}: ${key.replace(/^dkim(.*)/, (_, part) => `dkim.${part.toLowerCase()}`)}`])
    ) as Raw["names"];

    return {
        values: {
            host: profile.host,
            port: profile.port?.toString(),
            tls: profile.tls,
            user: profile.user,
            pass: profile.pass,
            dkimDomain: dkim.domain,
            dkimSelector: dkim.selector,
            dkimKey: dkim.key,
        },
        names,
        dir: path.dirname(file),
    };
}

function checkPort({ values, names }: Raw): number {
    if (!values.port) {
        return 25;
    }

    const port = Number(values.port);

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(`${names.port} is not a port number: ${values.port}`);
    }

    return port;
}

const THIS_MACHINE = ["localhost", "127.0.0.1", "::1"];

/** As set, or a default that never sends a password unencrypted over a network. */
function checkTls({ values, names }: Raw, host: string, port: number): TlsMode {
    if (values.tls) {
        const mode = TLS_MODES.find((item) => item === values.tls);
        if (!mode) {
            throw new Error(`${names.tls} must be one of ${TLS_MODES.join(", ")}, not: ${values.tls}`);
        }
        return mode;
    }

    if (port === 465) {
        return "implicit";
    }

    return values.user && !THIS_MACHINE.includes(host) ? "starttls" : "opportunistic";
}

function checkDkim({ values, names, dir }: Raw): Dkim | undefined {
    const { dkimDomain: domain, dkimSelector: selector, dkimKey } = values;

    if (!domain && !selector && !dkimKey) {
        return undefined;
    }

    if (!domain || !selector || !dkimKey) {
        const all = [names.dkimDomain, names.dkimSelector, names.dkimKey].join(", ");
        throw new Error(`Signing needs all three or none of: ${all}`);
    }

    // Said without repeating it.
    if (dkimKey.includes("-----BEGIN")) {
        throw new Error(`${names.dkimKey} must be the path of the key, not the key itself`);
    }

    let key: string;

    try {
        key = fs.readFileSync(path.resolve(dir, dkimKey), "utf8");
    } catch (err: any) {
        throw new Error(`${names.dkimKey}: ${err.message}`);
    }

    let type: string | undefined;

    try {
        type = createPrivateKey(key).asymmetricKeyType;
    } catch {
        // Handled below, with every other file that is not an RSA key.
    }

    if (type !== "rsa") {
        throw new Error(`${names.dkimKey} is not an RSA private key in PEM without a passphrase: ${dkimKey}`);
    }

    return { domain, selector, key };
}

/**
 * The settings of one profile, or those of the environment. Never a mixture: a
 * password from `.env` must not go to the server of a profile.
 *
 * Throws if any is wrong. The message never contains a password.
 */
export function loadSettings(profile?: string): Settings {
    const raw = profile === undefined ? fromEnv() : fromProfile(profile);
    const { user, pass } = raw.values;
    const host = raw.values.host || "localhost";
    const port = checkPort(raw);

    return {
        host,
        port,
        tls: checkTls(raw, host, port),
        auth: user ? { user, pass: pass ?? "" } : undefined,
        dkim: checkDkim(raw),
    };
}
