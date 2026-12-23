import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import path from "node:path";

// The default import is required: knex is CommonJS and Node sees no named
// `knex` export. `import { knex }` typechecks and builds, then fails at startup.
import knex, { type Knex } from "knex";
import dotenv from "dotenv";

import { ConfigError } from "./errors.js";

export interface DbConfig {
    driver: string;
    host: string;
    port: number;
    name: string;
    user: string;
    pass: string | undefined;
    tls: TlsConfig;
}

const TLS_MODES = ["off", "verify", "verify-ca"] as const;

/**
 * `verify` checks the server's certificate and host name, `verify-ca` only the
 * certificate. There is deliberately no mode that encrypts without checking:
 * over TLS, MySQL 8 is sent the password itself, so a fake server would get it.
 */
export interface TlsConfig {
    mode: (typeof TLS_MODES)[number];
    caFile?: string;
    /** The contents of `caFile`. */
    ca?: string;
}

const DRIVER = "mysql2";

const example = `You can create file: .env
in current directory
And rerun.

Please see example:

AUTH_DB_DRIVER = "mysql2"
AUTH_DB_HOST = "127.0.0.1"
AUTH_DB_PORT = "3306"
AUTH_DB_USER = "root"
AUTH_DB_PASS = "P@ssw0rd"
AUTH_DB_NAME = "userdb"`;

function readCa(file: string): string {
    try {
        const ca = readFileSync(path.resolve(file), "utf8");
        // mysql2 ignores a file that is not a certificate, and then blames the
        // server's certificate instead.
        new X509Certificate(ca);
        return ca;
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new ConfigError(`AUTH_DB_TLS_CA: cannot use "${file}" as a PEM certificate: ${reason}`);
    }
}

function parseTls(value: string, caFile: string, host: string): TlsConfig {
    const mode = TLS_MODES.find((name) => name === (value || "off"));

    if (!mode) {
        throw new ConfigError(`AUTH_DB_TLS: "${value}" is not one of ${TLS_MODES.join(", ")}`);
    }

    if (mode === "off") {
        if (caFile) {
            throw new ConfigError(
                "AUTH_DB_TLS_CA is set, but AUTH_DB_TLS is off. Set it to verify or verify-ca"
            );
        }
        return { mode };
    }

    if (mode === "verify-ca" && !caFile) {
        throw new ConfigError("AUTH_DB_TLS: verify-ca needs AUTH_DB_TLS_CA");
    }

    // mysql2 gives Node no name for an IP address, and Node then compares the
    // certificate with "localhost": right ones fail and wrong ones pass.
    if (mode === "verify" && isIP(host)) {
        throw new ConfigError(
            `AUTH_DB_TLS: verify cannot check an IP address (${host}). ` +
                "Set AUTH_DB_HOST to a host name, or use verify-ca"
        );
    }

    return caFile ? { mode, caFile, ca: readCa(caFile) } : { mode };
}

/** Read the settings from the environment and ./.env. Throws ConfigError. */
export function readConfig(): DbConfig {
    dotenv.config({ quiet: true });

    return parseConfig(process.env);
}

/** Check the settings and fill in the defaults. Throws ConfigError. */
export function parseConfig(env: Record<string, string | undefined>): DbConfig {
    const {
        AUTH_DB_DRIVER: driver = "",
        AUTH_DB_HOST: host = "",
        AUTH_DB_PORT: port = "",
        AUTH_DB_NAME: name = "",
        AUTH_DB_USER: user = "",
        AUTH_DB_PASS: pass,
        AUTH_DB_TLS: tls = "",
        AUTH_DB_TLS_CA: tlsCa = "",
    } = env;

    const missing = Object.entries({
        AUTH_DB_HOST: host,
        AUTH_DB_NAME: name,
        AUTH_DB_USER: user,
    })
        .filter(([, value]) => !value)
        .map(([key]) => key);

    if (missing.length) {
        throw new ConfigError(`Not set: ${missing.join(", ")}\n\n${example}`);
    }

    if (driver && driver !== DRIVER) {
        throw new ConfigError(
            `AUTH_DB_DRIVER: "${driver}" is not supported. Only MySQL and MariaDB are, through "${DRIVER}"`
        );
    }

    const portNumber = Number(port || 3306);
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
        throw new ConfigError(`AUTH_DB_PORT: "${port}" is not a port number`);
    }

    return {
        driver: DRIVER,
        host,
        port: portNumber,
        name,
        user,
        pass,
        tls: parseTls(tls, tlsCa, host),
    };
}

// The return type is inferred: knex passes `ssl` to mysql2 unchanged, but its own
// types do not know `verifyIdentity`.
export function connectionOptions(config: DbConfig) {
    const { mode, ca } = config.tls;

    return {
        host: config.host,
        port: config.port,
        user: config.user,
        password: config.pass,
        database: config.name,
        ...(mode !== "off" && {
            ssl: {
                ...(ca && { ca }),
                rejectUnauthorized: true,
                // Off by default in mysql2, which then accepts any trusted
                // certificate, whichever host it was issued for.
                verifyIdentity: mode === "verify",
            },
        }),
    };
}

/** Nothing connects until the first query. The caller must destroy() it. */
export function connect(config: DbConfig): Knex {
    return knex({
        client: config.driver,
        connection: connectionOptions(config),
        // Otherwise error messages carry the statement with its values filled
        // in, which for this table means password hashes.
        compileSqlOnError: false,
        // knex prints a stack trace to stdout for a failed connection, on top
        // of rejecting. The commands report the rejection.
        log: { warn() {} },
    });
}
