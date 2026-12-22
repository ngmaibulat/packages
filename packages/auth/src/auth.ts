#!/usr/bin/env -S node --no-warnings

import { connect, readConfig, type DbConfig } from "./db.js";
import { add, checkpw, chpw, del, FAILED, info, init, list, ping, YES } from "./dbutils.js";
import type { ExitCode } from "./dbutils.js";
import { ConfigError, describeError } from "./errors.js";
import { knexStore, type UserStore } from "./store.js";
import { helpText } from "./utils.js";

type Command = (store: UserStore, ...args: string[]) => Promise<ExitCode>;

const commands = new Map<string, Command>([
    ["ping", ping],
    ["init", init],
    ["list", list],
    ["add", add],
    ["delete", del],
    ["del", del],
    ["chpass", chpw],
    ["check", checkpw],
]);

async function main(cmd?: string, ...args: string[]): Promise<ExitCode> {
    if (cmd === "help") {
        console.log(helpText);
        return YES;
    }

    const command = cmd ? commands.get(cmd) : undefined;

    if (!command && cmd !== "info") {
        console.error(cmd ? `Unknown command: ${cmd}` : "example: auth <cmd>");
        console.error(helpText);
        return FAILED;
    }

    let config: DbConfig;
    try {
        config = readConfig();
    } catch (err) {
        if (err instanceof ConfigError) {
            console.error(err.message);
            return FAILED;
        }
        throw err;
    }

    if (!command) {
        return info(config);
    }

    const store = knexStore(connect(config));
    try {
        return await command(store, ...args);
    } finally {
        await store.close();
    }
}

// exitCode rather than exit(): output still being written to a pipe is not cut.
try {
    process.exitCode = await main(...process.argv.slice(2));
} catch (err) {
    // Node's own exit code for a crash is 1, which here would mean "no".
    console.error(describeError(err));
    process.exitCode = FAILED;
}
