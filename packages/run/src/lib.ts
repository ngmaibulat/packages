import path from "node:path";
import { runVT, warn, type ExecOptions } from "./librun";
import { getLogDir, getLogFileName } from "./logging/logging";
import { DBLog } from "@/logging/dblog";
import { WebLog } from "@/logging/weblog";

export type { ExecOptions };

export type RunResult = {
    /** The command's exit code; 128 + signal, 126 and 127 as in a shell. */
    rc: number;
    /** Ctrl+C was pressed, or a signal arrived, while the command ran. */
    interrupted: boolean;
};

/**
 * Load the env file, run the command and record it. Problems with the record
 * are reported on stderr and never stop the command or change its exit code.
 */
export async function execute(
    cmd: string,
    args: string[],
    clean = false,
    envfile = "",
    options: ExecOptions = {}
): Promise<RunResult> {
    if (clean) {
        cleanVars();
    }

    let envFullPath = "";

    const dotenv = await import("dotenv");
    if (envfile) {
        const { error } = dotenv.config({ path: envfile, quiet: true });
        if (error) throw error;
        envFullPath = path.resolve(envfile);
    } else {
        dotenv.config({ quiet: true });
    }

    const uuid = crypto.randomUUID();
    const logFile = getLogFileName(cmd, uuid);
    let logDir: string | null = null;

    try {
        logDir = await getLogDir();
    } catch (error) {
        warn("cannot create the log directory", error);
    }

    const logPath = logDir && path.join(logDir, logFile);
    const cwd = process.cwd();
    const { rc, output, interrupted } = await runVT(cmd, args, logPath, options);

    // The local record first: the web logger may be slow or gone.
    if (logDir) {
        try {
            const db = new DBLog(logDir);
            db.insertLog(cwd, cmd, args, logFile, envFullPath, rc);
            db.close();
        } catch (error) {
            warn("cannot record the run", error);
        }
    }

    if (process.env.NGM_LOG_URL) {
        try {
            const weblogger = new WebLog(process.env.NGM_LOG_URL);
            await Promise.all([
                weblogger.insertOutput(uuid, output),
                weblogger.insertLog(cwd, cmd, args, envFullPath, rc, uuid),
            ]);
        } catch (error) {
            warn("cannot reach the web logger", error);
        }
    }

    return { rc, interrupted };
}

/** Run a command once. Resolves to its exit code. */
export async function run(
    cmd: string,
    args: string[],
    clean = false,
    envfile = "",
    options: ExecOptions = {}
): Promise<number> {
    const { rc } = await execute(cmd, args, clean, envfile, options);
    return rc;
}

export function cleanVars() {
    const keep = new Set(["PATH", "HOME", "SHELL"]);
    const envKeys = Object.keys(process.env);

    for (const key of envKeys) {
        const allowed = keep.has(key);

        if (!allowed) {
            delete process.env[key];
        }
    }
}

async function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Run a command `runs` times, one after the other. Resolves to the exit codes,
 * fewer than `runs` of them if it was interrupted.
 */
export async function runMultiple(
    program: string,
    args: string[],
    clean = false,
    envfile = "",
    runs = 1,
    pause = 0,
    options: ExecOptions = {}
): Promise<number[]> {
    const result: number[] = [];

    for (let i = 0; i < runs; i++) {
        if (i > 0) {
            console.log("\n");

            if (pause) {
                await sleep(pause * 1000);
            }
        }

        const { rc, interrupted } = await execute(program, args, clean, envfile, options);
        result.push(rc);

        if (interrupted) {
            break;
        }
    }

    return result;
}

/** Repeat a command until it is interrupted. Resolves to the last exit code. */
export async function runForever(
    program: string,
    args: string[],
    clean = false,
    envfile = "",
    pause = 0,
    options: ExecOptions = {}
): Promise<number> {
    const codes = await runMultiple(program, args, clean, envfile, Infinity, pause, options);
    return codes[codes.length - 1];
}
