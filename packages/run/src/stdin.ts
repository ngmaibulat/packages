import { execFileSync, spawnSync } from "node:child_process";
import {
    accessSync,
    constants,
    createWriteStream,
    fstatSync,
    mkdtempSync,
    readFileSync,
    rmSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { isatty } from "node:tty";

/** How the command gets our stdin. */
export type Stdin = {
    /** What to spawn in place of the command itself. */
    file: string;
    args: string[];
    /** Called once the command is running. `write` types into its terminal. */
    attach(write: (data: string) => void): void;
    /** Gives the terminal back. Safe to call more than once. */
    detach(): void;
};

/**
 * Is this process in the terminal's foreground group? Switching the terminal
 * to raw mode from the background (`run job &`) would stop us with SIGTTOU.
 */
function inForeground(): boolean {
    try {
        const stat = readFileSync("/proc/self/stat", "utf8");
        // The second field, the program name, may itself contain spaces.
        const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
        return fields[2] === fields[5]; // pgrp and tpgid
    } catch {
        return true;
    }
}

function none(cmd: string, args: string[]): Stdin {
    return { file: cmd, args, attach() {}, detach() {} };
}

/** Keys go to the command as they are, Ctrl+C included. */
function fromTerminal(cmd: string, args: string[]): Stdin {
    const { stdin } = process;
    let onData: ((data: Buffer) => void) | null = null;

    const detach = () => {
        if (!onData) {
            return;
        }

        stdin.off("data", onData);
        onData = null;
        stdin.setRawMode(false);
        stdin.pause();
        process.off("exit", detach);
    };

    return {
        file: cmd,
        args,
        attach(write) {
            onData = (data) => write(data.toString("utf8"));
            stdin.setRawMode(true);
            // The command's own terminal has already turned "\n" into "\r\n", or
            // has been told not to, as `vim` does. Ours must not do it again.
            // setRawMode(false) brings the original settings back.
            spawnSync("stty", ["-opost"], { stdio: ["inherit", "ignore", "ignore"] });
            stdin.on("data", onData);
            stdin.resume();
            process.on("exit", detach);
        },
        detach,
    };
}

/**
 * Piped input must not go through the pseudoterminal: it would echo the text
 * into the output, cut long lines and act on control bytes. So a shell opens
 * `source` as stdin and then becomes the command, whose stdout is still a tty.
 *
 * The command also gets the terminal as descriptor 9. Many programs close stdout
 * and stderr just before they exit. With nothing else holding the terminal open,
 * node-pty then hangs up, and SIGHUP turns a success into exit code 129.
 */
function redirected(cmd: string, args: string[], source: string, position: number) {
    // `sh` may be bash, which adds these to the environment.
    const extra = ["PWD", "OLDPWD", "SHLVL"].filter((name) => process.env[name] === undefined);
    const script = [
        'exec <"$1"',
        // The file is opened anew, so skip what was already read from it.
        '[ "$2" = 0 ] || dd bs="$2" count=1 >/dev/null 2>&1',
        "shift 2",
        ...(extra.length ? [`unset ${extra.join(" ")}`] : []),
        'exec "$@" 9>&1',
    ].join("; ");

    return { file: "/bin/sh", args: ["-c", script, "sh", source, String(position), cmd, ...args] };
}

/** Sockets cannot be opened a second time, so copy them through a fifo. */
function fromSocket(cmd: string, args: string[]): Stdin {
    const dir = mkdtempSync(path.join(os.tmpdir(), "run-stdin-"));
    const fifo = path.join(dir, "stdin");
    execFileSync("mkfifo", ["-m", "600", fifo]);

    return {
        ...redirected(cmd, args, fifo, 0),
        attach() {
            const out = createWriteStream(fifo);
            // The command may exit, or close its stdin, before reading it all.
            out.on("error", () => {});
            process.stdin.on("error", () => {});
            process.stdin.pipe(out);
        },
        detach() {
            process.stdin.unpipe();
            process.stdin.pause();
            (process.stdin as unknown as { unref?: () => void }).unref?.();
            rmSync(dir, { recursive: true, force: true });
        },
    };
}

export function connectStdin(cmd: string, args: string[]): Stdin {
    try {
        if (isatty(0)) {
            return inForeground() ? fromTerminal(cmd, args) : none(cmd, args);
        }

        if (fstatSync(0).isSocket()) {
            return fromSocket(cmd, args);
        }

        const source = `/proc/${process.pid}/fd/0`;
        accessSync(source, constants.R_OK);
        const info = readFileSync("/proc/self/fdinfo/0", "utf8");
        const position = fstatSync(0).isFile() ? Number(/^pos:\s*(\d+)/m.exec(info)?.[1] ?? 0) : 0;
        return { ...redirected(cmd, args, source, position), attach() {}, detach() {} };
    } catch {
        // No /proc, or no stdin at all: the command gets an idle terminal.
        return none(cmd, args);
    }
}
