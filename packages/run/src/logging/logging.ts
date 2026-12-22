import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";

export function pad(num: number) {
    return num.toString().padStart(2, "0");
}

function formatDateTime(date = new Date()) {
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    const seconds = pad(date.getSeconds());

    return `${year}-${month}-${day}_${hours}-${minutes}-${seconds}`;
}

export async function getLogDir() {
    const logDir = path.join(os.homedir(), ".local", "state", "ngm", "logs");
    await fs.mkdir(logDir, { recursive: true, mode: 0o700 });
    // Logs hold whatever a command printed, and older versions left the
    // directory open to other users.
    await fs.chmod(logDir, 0o700);

    return logDir;
}

/**
 * Unique per run: two runs in the same second must not share a file. `cmd` may
 * be a path, so only its last part is used, with anything unusual replaced.
 */
export function getLogFileName(cmd: string, uuid: string = crypto.randomUUID()) {
    const name = path.basename(cmd).replace(/[^\w.-]/g, "_").slice(0, 64);
    const filename = `run-${formatDateTime()}-${name}-${uuid.slice(0, 8)}.log`;
    return filename;
}

export async function getLogFile(cmd: string) {
    const logDir = await getLogDir();
    const filename = getLogFileName(cmd);
    const logPath = `${logDir}/${filename}`;

    return logPath;
}
