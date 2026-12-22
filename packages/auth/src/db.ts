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

/** Read the settings from the environment and ./.env. Throws ConfigError. */
export function readConfig(): DbConfig {
    dotenv.config({ quiet: true });

    const {
        AUTH_DB_DRIVER: driver = "",
        AUTH_DB_HOST: host = "",
        AUTH_DB_PORT: port = "",
        AUTH_DB_NAME: name = "",
        AUTH_DB_USER: user = "",
        AUTH_DB_PASS: pass,
    } = process.env;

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

    return { driver: DRIVER, host, port: portNumber, name, user, pass };
}

/** Nothing connects until the first query. The caller must destroy() it. */
export function connect(config: DbConfig): Knex {
    return knex({
        client: config.driver,
        connection: {
            host: config.host,
            port: config.port,
            user: config.user,
            password: config.pass,
            database: config.name,
        },
        // Otherwise error messages carry the statement with its values filled
        // in, which for this table means password hashes.
        compileSqlOnError: false,
        // knex prints a stack trace to stdout for a failed connection, on top
        // of rejecting. The commands report the rejection.
        log: { warn() {} },
    });
}
