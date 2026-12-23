import fs from "node:fs";
import path from "node:path";

import { genPassword, genSql, outputFiles, removeFiles, writePrivate } from "./utils";

/** What the script does to the machine. The tests pass their own. */
export type System = {
    /** Is there a MySQL or MariaDB server program? */
    hasServer(): Promise<boolean>;
    /** Install the server and start it, now and at boot. */
    install(): Promise<void>;
    /** Run a query as root without a password. Null if that login fails. */
    query(sql: string): Promise<string | null>;
    /** Run statements as root without a password. Throws if one fails. */
    execute(sql: string): Promise<void>;
};

/** The script cannot go on. The message is complete and meant for the user. */
export class StopError extends Error {}

const USERS = "select user from mysql.user where user in ('appro', 'apprw');";

/**
 * Create the database, its users and the files with their passwords in `dir`.
 * Everything that can stop it is checked before anything is changed.
 *
 * @returns the names of the files
 */
export async function deploy(system: System, dbname: string, dir: string): Promise<string[]> {
    const passwords = { root: genPassword(12), appro: genPassword(12), apprw: genPassword(12) };
    const files = outputFiles(dbname, passwords);

    // An earlier run left these, and they may hold the only copy of its passwords.
    const existing = Object.keys(files).filter((name) => fs.existsSync(path.join(dir, name)));

    if (existing.length) {
        throw new StopError(`Already here, move them away first: ${existing.join(", ")}`);
    }

    // Before apt, which would upgrade and start a server that is already there.
    if (await system.hasServer()) {
        await checkUnused(system, "Nothing was changed.");
    } else {
        await system.install();
        // A data directory can outlive the package.
        await checkUnused(system, "MySQL was installed, nothing else was changed.");
    }

    // Before the passwords are set, so that they cannot be set and then lost.
    const written = writePrivate(dir, files);

    try {
        await system.execute(genSql(passwords.root, passwords.appro, passwords.apprw, dbname));
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);

        try {
            // They did not exist before, and would stop the next attempt.
            await system.execute("drop user if exists appro, apprw;");
        } catch {
            throw new StopError(
                `Failed: ${reason}\nIt is not clear how much was done. ` +
                    `Keep ${Object.keys(files).join(", ")}: the passwords in them may already be in use.`
            );
        }

        removeFiles(written);
        throw new StopError(`Failed: ${reason}\nIt can be run again.`);
    }

    return Object.keys(files);
}

async function checkUnused(system: System, outcome: string) {
    const users = await system.query(USERS);

    if (users === null) {
        throw new StopError(
            "MySQL is already set up, or is not running: " +
                `root cannot log in without a password. ${outcome}`
        );
    }

    if (users.trim()) {
        throw new StopError(`MySQL is already set up: it has the users appro or apprw. ${outcome}`);
    }
}
