import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const packageRoot = path.resolve(import.meta.dirname, "..");
const register = path.join(packageRoot, "test/register.ts");

export interface Result {
    code: number | null;
    timedOut: boolean;
    stdout: string;
    stderr: string;
}

/**
 * Run one of the package's bins as a real child process.
 *
 * It runs in an empty temporary directory with every inherited AUTH_DB_*
 * variable removed, so a developer's own .env or shell is never used. A child
 * that does not exit in time is killed and reported as `timedOut`: a hang is a
 * bug this package has shipped before.
 *
 * AUTH_BIN_DIR runs the compiled bins from that directory instead of src/.
 */
export async function runBin(
    bin: "auth" | "bcrypt" | "bcrypt-compare",
    args: string[],
    env: Record<string, string> = {},
    timeout = 15_000
): Promise<Result> {
    const cwd = await mkdtemp(path.join(tmpdir(), "auth-test-"));
    const inherited = Object.fromEntries(
        Object.entries(process.env).filter(
            // NODE_TEST_CONTEXT would make the child report as a test file.
            ([name]) => !name.startsWith("AUTH_DB_") && name !== "NODE_TEST_CONTEXT"
        )
    );

    const binDir = process.env.AUTH_BIN_DIR;
    const script = binDir
        ? [path.resolve(packageRoot, binDir, `${bin}.js`)]
        : ["--import", register, path.join(packageRoot, "src", `${bin}.ts`)];

    try {
        return await new Promise<Result>((resolve, reject) => {
            const child = spawn(process.execPath, ["--no-warnings", ...script, ...args], {
                cwd,
                env: { ...inherited, ...env },
                stdio: ["ignore", "pipe", "pipe"],
            });

            let stdout = "";
            let stderr = "";
            let timedOut = false;

            child.stdout.setEncoding("utf8").on("data", (chunk) => (stdout += chunk));
            child.stderr.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));

            const timer = setTimeout(() => {
                timedOut = true;
                child.kill("SIGKILL");
            }, timeout);

            child.on("error", (err) => {
                clearTimeout(timer);
                reject(err);
            });
            child.on("close", (code) => {
                clearTimeout(timer);
                resolve({ code, timedOut, stdout, stderr });
            });
        });
    } finally {
        await rm(cwd, { recursive: true, force: true });
    }
}
