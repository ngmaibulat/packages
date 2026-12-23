import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const LOCK = /^\.sendeml-(.+)-(\d+)\.lock$/;

export function isLockFile(file: string): boolean {
    return LOCK.test(path.basename(file));
}

function isRunning(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch (err: any) {
        // EPERM: it runs as another user.
        return err.code !== "ESRCH";
    }
}

/** Whether the run that made the lock may still be going. */
async function isHeld(file: string): Promise<boolean> {
    const [, host, pid] = LOCK.exec(path.basename(file))!;

    if (decodeURIComponent(host) !== os.hostname()) {
        return true;
    }

    try {
        const { mtimeMs } = await fs.stat(file);
        const started = Date.now() - os.uptime() * 1000;
        // Older than the last start of this machine: the number is another process now.
        // The minute allows for a clock that was corrected in between.
        return mtimeMs > started - 60_000 && isRunning(Number(pid));
    } catch (err: any) {
        if (err.code === "ENOENT") {
            return false;
        }
        throw err;
    }
}

/**
 * Claim `dir` for this process, and resolve to what gives it up. Throws if
 * another run has it.
 *
 * Each run makes a file of its own and then looks for others, so of two runs
 * at least one sees the other. Both may give way, but never do both go on. One
 * shared file could not be taken over safely after a crash.
 */
export async function lockDir(dir: string): Promise<() => Promise<void>> {
    const name = `.sendeml-${encodeURIComponent(os.hostname())}-${process.pid}.lock`;
    const own = path.join(dir, name);
    const release = () => fs.rm(own, { force: true });

    // Replaces a file that an earlier process of the same number left.
    await fs.rm(own, { force: true });
    await fs.writeFile(own, "");

    try {
        for (const other of (await fs.readdir(dir)).filter((file) => isLockFile(file) && file !== name)) {
            const file = path.join(dir, other);

            if (await isHeld(file)) {
                throw new Error(
                    `Another run is using ${dir}, so nothing was sent. If there is none, delete ${file}`
                );
            }

            await fs.rm(file, { force: true });
        }
    } catch (err) {
        await release();
        throw err;
    }

    return release;
}
