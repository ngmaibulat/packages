#!/usr/bin/env -S node --no-warnings

import readline from "node:readline";
import { getCommand, runShell } from "@/shell/lib";

console.log('Type "exit" to quit.');
const prompt = "> ";

if (process.stdin.isTTY) {
    let history: string[] = [];

    while (true) {
        // One interface per line, so that a command such as `vim` gets the
        // keyboard to itself while it runs.
        const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout,
            history,
        });
        rl.on("history", (lines) => (history = lines));

        const cmdline = await getCommand(rl, prompt);
        rl.close();

        if (cmdline === null) break;
        await runShell(cmdline, rl, true);
    }

    console.log("");
} else {
    const rl = readline.createInterface({ input: process.stdin });

    for await (const line of rl) {
        await runShell(line.trim(), rl);
    }
}
