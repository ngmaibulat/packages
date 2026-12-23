import bcrypt from "bcryptjs";

import type { DbConfig } from "./db.js";
import { describeError, isDuplicate } from "./errors.js";
import { hashPassword } from "./password.js";
import type { UserStore } from "./store.js";

/**
 * What every command returns, and the process exits with.
 *
 * YES: the answer is yes, or it is done. NO: wrong password, no such user,
 * already exists. FAILED: it could not run, so there is no answer.
 */
export const YES = 0;
export const NO = 1;
export const FAILED = 2;

export type ExitCode = typeof YES | typeof NO | typeof FAILED;

function usage(text: string): ExitCode {
    console.error(`Usage: auth ${text}`);
    return FAILED;
}

function no(text: string): ExitCode {
    console.error(text);
    return NO;
}

/** Run `action` only if the database is reachable and has the users table. */
async function withSchema(
    store: UserStore,
    failure: string,
    action: () => Promise<ExitCode>
): Promise<ExitCode> {
    try {
        await store.ping();
    } catch (err) {
        console.error(`Cannot access the database: ${describeError(err)}`);
        return FAILED;
    }

    try {
        if (!(await store.hasSchema())) {
            console.error("schema has not been created");
            console.error("run: auth init");
            return FAILED;
        }

        return await action();
    } catch (err) {
        console.error(`${failure}: ${describeError(err)}`);
        return FAILED;
    }
}

export function info(config: DbConfig): ExitCode {
    const { tls, ...rest } = config;

    console.log("");
    console.log({
        ...rest,
        pass: config.pass ? "********" : "(not set)",
        tls: tls.mode,
        ...(tls.caFile && { tlsCa: tls.caFile }),
    });
    return YES;
}

export async function ping(store: UserStore): Promise<ExitCode> {
    console.log("Testing db connection...");

    try {
        await store.ping();
    } catch (err) {
        console.error(`Cannot access the database: ${describeError(err)}`);
        return FAILED;
    }

    console.log("OK");
    return YES;
}

export async function init(store: UserStore): Promise<ExitCode> {
    try {
        if (await store.hasSchema()) {
            return no("table exists: users");
        }

        await store.createSchema();
    } catch (err) {
        console.error(`Init failed: ${describeError(err)}`);
        return FAILED;
    }

    console.log("OK");
    return YES;
}

export async function list(store: UserStore): Promise<ExitCode> {
    return withSchema(store, "List failed", async () => {
        const users = await store.list();

        if (!users.length) {
            console.log("No records found");
        }
        for (const user of users) {
            console.log(user);
        }

        return YES;
    });
}

export async function add(store: UserStore, email?: string, pass?: string): Promise<ExitCode> {
    if (!email || !pass) {
        return usage("add <email> <password>");
    }

    return withSchema(store, "Creation failed", async () => {
        const hash = await hashPassword(pass);

        try {
            await store.create(email, hash);
        } catch (err) {
            if (isDuplicate(err)) {
                return no("User already exists");
            }
            throw err;
        }

        console.log("OK");
        return YES;
    });
}

export async function chpw(store: UserStore, email?: string, pass?: string): Promise<ExitCode> {
    if (!email || !pass) {
        return usage("chpass <email> <password>");
    }

    return withSchema(store, "Change Password failed", async () => {
        if (!(await store.setHash(email, await hashPassword(pass)))) {
            return no("User not found");
        }

        console.log("OK");
        return YES;
    });
}

export async function del(store: UserStore, email?: string): Promise<ExitCode> {
    if (!email) {
        return usage("delete <email>");
    }

    return withSchema(store, "Delete failed", async () => {
        if (!(await store.remove(email))) {
            return no("User not found");
        }

        console.log("OK");
        return YES;
    });
}

export async function checkpw(store: UserStore, email?: string, pass?: string): Promise<ExitCode> {
    if (!email || !pass) {
        return usage("check <email> <password>");
    }

    return withSchema(store, "Check failed", async () => {
        const user = await store.find(email);

        if (!user) {
            return no("User not found");
        }
        if (!(await bcrypt.compare(pass, user.hash))) {
            return no("Fail: Username/password IS NOT correct");
        }

        console.log("Success: Correct username/password!");
        return YES;
    });
}
