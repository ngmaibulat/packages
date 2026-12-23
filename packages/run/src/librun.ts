import { closeSync, openSync, writeSync } from "node:fs";

import { findProblem } from "./exe";
import { connectStdin } from "./stdin";
import { VT } from "./vt";

export type ExecOptions = {
    /** Give the command our stdin: the keyboard, or whatever is piped in. */
    input?: boolean;
    /** Print output as it arrives, rather than all at once at the end. */
    live?: boolean;
};

export type ExecResult = {
    /** The command's exit code; 128 + signal, 126 and 127 as in a shell. */
    rc: number;
    output: string;
    /** Ctrl+C was pressed, or a signal arrived, while the command ran. */
    interrupted: boolean;
};

const SIGNALS: NodeJS.Signals[] = ["SIGINT", "SIGTERM", "SIGHUP"];

export function warn(what: string, error: unknown) {
    console.error(`run: ${what}: ${(error as Error).message}`);
}

/** What is running now, for the listener below. */
const running = new Set<VT>();
let watchingStdout = false;

/**
 * `run yes | head`: nobody is reading any more. The listener stays for good,
 * because the error can also arrive after the command has ended, and there is
 * only one, however many commands are run: each would keep its output in memory.
 */
function watchStdout() {
    if (watchingStdout) return;
    watchingStdout = true;
    process.stdout.on("error", () => {
        for (const vt of running) vt.kill("SIGPIPE");
    });
}

/** The log is written as the output arrives, so a crash loses nothing. */
function openLog(logPath: string | null) {
    let fd = -1;

    const attempt = (action: () => void) => {
        try {
            action();
        } catch (error) {
            warn("cannot write the log", error);
            fd = -1;
        }
    };

    if (logPath) {
        attempt(() => (fd = openSync(logPath, "w", 0o600)));
    }

    return {
        write: (data: string) => fd >= 0 && attempt(() => writeSync(fd, data)),
        close: () => fd >= 0 && attempt(() => closeSync(fd)),
    };
}

/** Run a command in a pseudoterminal, print its output and write it to `logPath`. */
export async function runVT(
    cmd: string,
    args: string[],
    logPath: string | null,
    options: ExecOptions = {}
): Promise<ExecResult> {
    const { input = false, live = true } = options;
    const log = openLog(logPath);
    const problem = findProblem(cmd, process.env.PATH ?? "");

    if (problem) {
        const output = `run: ${problem.message}\n`;
        log.write(output);
        log.close();
        process.stderr.write(output);
        return { rc: problem.code, output, interrupted: false };
    }

    const { stdout } = process;
    const vt = stdout.isTTY
        ? new VT(process.env.TERM || "xterm-color", stdout.columns || 80, stdout.rows || 40)
        : new VT();

    const stdin = input ? connectStdin(cmd, args) : null;
    let interrupted = false;

    const onSignal = (signal: NodeJS.Signals) => {
        interrupted = true;
        vt.kill(signal);
    };
    const onResize = () => vt.resize(stdout.columns, stdout.rows);
    watchStdout();
    running.add(vt);
    for (const signal of SIGNALS) process.on(signal, onSignal);
    stdout.on("resize", onResize);

    try {
        // A terminal answers cursor queries itself, if we forward the answer.
        const terminal = live && stdout.isTTY === true && stdin?.file === cmd && process.stdin.isTTY;
        const done = vt.spawn(
            stdin?.file ?? cmd,
            stdin?.args ?? args,
            (data) => {
                log.write(data);
                if (live && !terminal) stdout.write(data);
            },
            terminal ? (data) => stdout.write(data) : undefined
        );

        stdin?.attach((data) => {
            if (data.includes("\x03")) interrupted = true;
            vt.write(data);
        });

        await done;

        const output = vt.output();
        if (!live) stdout.write(output);

        return { rc: vt.exitCode, output, interrupted };
    } finally {
        running.delete(vt);
        stdin?.detach();
        log.close();
        for (const signal of SIGNALS) process.off(signal, onSignal);
        stdout.off("resize", onResize);
    }
}

export async function runSpawn(cmd: string, args: string[]) {
    const child_process = await import("node:child_process");
    const spawn = child_process.spawn;

    return spawn(cmd, args, { stdio: "inherit" });
}
