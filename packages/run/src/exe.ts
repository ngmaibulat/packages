import { accessSync, constants, statSync } from "node:fs";
import path from "node:path";

/** The exit codes a shell uses for a command it could not start. */
export const NOT_EXECUTABLE = 126;
export const NOT_FOUND = 127;

export type ExeProblem = { code: number; message: string };

function isFile(file: string): boolean {
    try {
        return statSync(file).isFile();
    } catch {
        return false;
    }
}

export function isExecutable(file: string): boolean {
    if (!isFile(file)) {
        return false;
    }

    try {
        accessSync(file, constants.X_OK);
        return true;
    } catch {
        return false;
    }
}

/**
 * Why `cmd` cannot be started, or null if it can.
 *
 * Asked before the fork: a pty reports a failed exec as output plus exit code
 * 1, which looks the same as a command that ran and failed.
 */
export function findProblem(cmd: string, envPath: string): ExeProblem | null {
    if (cmd.includes("/")) {
        if (isExecutable(cmd)) {
            return null;
        }

        try {
            statSync(cmd);
        } catch {
            return { code: NOT_FOUND, message: `${cmd}: No such file or directory` };
        }

        const reason = isFile(cmd) ? "Permission denied" : "Not a file";
        return { code: NOT_EXECUTABLE, message: `${cmd}: ${reason}` };
    }

    // An empty entry in PATH means the current directory.
    const found = envPath.split(":").some((dir) => isExecutable(path.join(dir || ".", cmd)));
    return found ? null : { code: NOT_FOUND, message: `${cmd}: command not found` };
}
