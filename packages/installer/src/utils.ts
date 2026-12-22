import { randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export function isRoot() {
    return typeof process.getuid === "function" && process.getuid() === 0;
}

/** Letters, digits and symbols that need no escaping in SQL strings or .env files. */
const CHARS = "0123456789abcdefghijklmnopqrstuvwxyz!@#$%^&*()ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function genPassword(length: number) {
    return Array.from({ length }, () => CHARS[randomInt(CHARS.length)]).join("");
}

const SYSTEM_DATABASES = ["information_schema", "mysql", "performance_schema", "sys"];

/** Why `name` cannot be used for the new database, or null. */
export function checkDatabaseName(name: string): string | null {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) {
        return "use 1 to 64 letters, digits, _ and - for the database name";
    }

    if (SYSTEM_DATABASES.includes(name.toLowerCase())) {
        return `${name} belongs to MySQL itself`;
    }

    return null;
}

/**
 * The root password comes last: until then a failure leaves root able to log in
 * as before, so the script can simply be run again.
 */
export function genSql(rootPw: string, approPw: string, apprwPw: string, dbname: string) {
    // In GRANT, and only there, an unescaped _ stands for any character.
    const pattern = dbname.replaceAll("_", "\\_");

    return `
create database if not exists \`${dbname}\`;

create user appro identified with caching_sha2_password by '${approPw}';
create user apprw identified with caching_sha2_password by '${apprwPw}';

grant select on \`${pattern}\`.* to appro@'%';
grant all privileges on \`${pattern}\`.* to apprw@'%';

alter user root@localhost identified with caching_sha2_password by '${rootPw}';
`;
}

export function createEnv(dbname: string, user: string, pass: string): string {
    return `
DB_DRIVER = "mysql2"
DB_HOST = "127.0.0.1"
DB_PORT = "3306"
DB_USER = "${user}"
DB_PASS = "${pass}"
DB_NAME = "${dbname}"
`;
}

export type Passwords = { root: string; appro: string; apprw: string };

/** Everything the script leaves in the current directory, by file name. */
export function outputFiles(dbname: string, passwords: Passwords): Record<string, string> {
    return {
        "root.env": createEnv(dbname, "root", passwords.root),
        "appro.env": createEnv(dbname, "appro", passwords.appro),
        "apprw.env": createEnv(dbname, "apprw", passwords.apprw),
        "db.js": genKnex(),
    };
}

/**
 * Write files only their owner can read, and never over an existing one. Under
 * sudo they go to the user who called it, who could not read them otherwise.
 */
export function writePrivate(dir: string, files: Record<string, string>, env = process.env) {
    const uid = Number(env.SUDO_UID);
    const gid = Number(env.SUDO_GID);
    const written: string[] = [];

    try {
        for (const [name, content] of Object.entries(files)) {
            const file = path.join(dir, name);
            fs.writeFileSync(file, content, { mode: 0o600, flag: "wx" });
            written.push(file);

            if (isRoot() && uid > 0 && gid >= 0) {
                fs.chownSync(file, uid, gid);
            }
        }
    } catch (err) {
        removeFiles(written);
        throw err;
    }

    return written;
}

export function removeFiles(files: string[]) {
    for (const file of files) {
        fs.rmSync(file, { force: true });
    }
}

export function genKnex() {
    const tpl = `

    import knexpkg from "knex";
    import dotenv from "dotenv";

    dotenv.config();

    export const dbinfo = {
        driver: process.env.DB_DRIVER,
        host: process.env.DB_HOST,
        port: parseInt(process.env.DB_PORT || "3306"),
        name: process.env.DB_NAME,
        user: process.env.DB_USER,
        pass: process.env.DB_PASS,
    };

    export const db = knexpkg.knex({
        client: dbinfo.driver,
        connection: {
            host: dbinfo.host,
            port: dbinfo.port,
            user: dbinfo.user,
            password: dbinfo.pass,
            database: dbinfo.name,
        },
    });

    `;

    return tpl;
}
