#!/usr/bin/env -S node --no-warnings

// The published bin runs under plain node, so zx's globals ($, chalk, echo,
// os, ...) have to be imported rather than supplied by the interpreter.
import "zx/globals";

// zx 8 defaults $.verbose to false. This script exists to show the output of
// the apt/ufw commands it drives, which is what zx 7 did by default.
$.verbose = true;

import fs from "node:fs";
import { createInterface } from "node:readline/promises";

import { apply, parseCommandLine, parsePolicy, sshPort, USAGE, UsageError } from "./lib";

async function confirm(question: string) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });

    try {
        return /^y(es)?$/i.test((await rl.question(chalk.yellowBright(question))).trim());
    } finally {
        rl.close();
    }
}

function readPolicy(file: string) {
    try {
        return fs.readFileSync(file, "utf8");
    } catch (err) {
        throw new UsageError(`Cannot read ${file}: ${(err as NodeJS.ErrnoException).code}`);
    }
}

try {
    const options = parseCommandLine(process.argv.slice(2));

    if (!options) {
        console.log(USAGE);
        process.exit(0);
    }

    const done = await apply(parsePolicy(readPolicy(options.file)), options, {
        isRoot: process.getuid?.() === 0,
        sshPort: sshPort(),
        confirm: process.stdin.isTTY ? confirm : null,
        log: (message) => console.log(chalk.yellowBright(message)),
        run: async (command) => {
            await $`${command}`;
            console.log("");
        },
    });

    if (!done) {
        console.log("Nothing was changed.");
        process.exitCode = 1;
    }
} catch (err) {
    console.error(chalk.red(err instanceof Error ? err.message : err));
    process.exitCode = err instanceof UsageError ? 2 : 1;
}
