import type readline from "node:readline";

import { findProblem, isExecutable } from "@/exe";
import { mapCommands } from "@/shell/commands";
import { run } from "@/lib";

export async function checkExe(path: string): Promise<boolean> {
    return isExecutable(path);
}

export async function findExe(cmd: string, envPath: string): Promise<boolean> {
    return findProblem(cmd, envPath) === null;
}

/** Ask for a line. Null when there is no more input. */
export async function getCommand(rl: readline.Interface, prompt: string): Promise<string | null> {
    return new Promise((resolve) => {
        const onClose = () => resolve(null);
        rl.once("close", onClose);
        rl.question(prompt, (input) => {
            rl.off("close", onClose);
            resolve(input.trim());
        });
    });
}

/**
 * Run one line. `input` gives the command the keyboard; the caller must have
 * let go of it.
 */
export async function runShell(cmdline: string, rl: readline.Interface, input = false) {
    if (!cmdline) {
        return;
    }

    // Advanced
    // pipes: cmd1 | cmd2
    // redirect: cmd > file.out
    // env vars: cmd $var

    // Configs in DB
    // env
    // aliases
    // functons

    // Commands
    // pwd
    // cd
    // exit
    // whoami
    // history
    // envload
    // envclean

    // split cmdline to cmd and args[]
    const splitted = cmdline.split(/\s+/);
    const cmd = splitted[0];
    const args = splitted.slice(1);

    // search for built-in commands -> run, if found
    const func = mapCommands.get(cmd);

    if (func) {
        func(args, rl);
        return;
    }

    // search for executables in PATH -> run, if found
    const envPath = process.env.PATH || "";
    const found = await findExe(cmd, envPath);

    if (found) {
        // run command
        await run(cmd, args, false, "", { input });
    } else {
        console.log(`Command Not Found: ${cmd}`);
    }
}
