import type { PathLike } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import isFile from "@aibulat/isfile";

export async function isDir(dirname: string): Promise<boolean> {
    if (!dirname) {
        throw new Error("Invalid Argument");
    }

    try {
        const stats = await fs.stat(dirname);
        return stats.isDirectory();
    } catch (err: any) {
        // ENOTDIR: a path below something that is a file.
        if (err.code === "ENOENT" || err.code === "ENOTDIR") {
            return false;
        }
        throw err;
    }
}

/** .gitkeep, .DS_Store, the swap file of an editor. */
export function isHidden(file: string): boolean {
    return path.basename(file).startsWith(".");
}

export async function canWrite(dirname: string): Promise<boolean> {
    try {
        await fs.access(dirname, fs.constants.W_OK | fs.constants.X_OK);
        return true;
    } catch {
        return false;
    }
}

/**
 * With `filesOnly`, full paths of the files. An entry that cannot be inspected is
 * among them, so that reading it gives the reason and the others are not lost.
 */
export async function lsDir(dirname: string, filesOnly: boolean = false) {
    const found = await isDir(dirname);

    if (!found) {
        throw new Error(`Directory not found: ${dirname}`);
    }

    const files = await fs.readdir(dirname);

    if (filesOnly) {
        const res = [];

        for (const item of files) {
            const rpath = path.resolve(dirname, item);
            const checked = await isFile(rpath).catch(() => true);
            if (checked) {
                res.push(rpath);
            }
        }

        return res;
    }

    return files;
}

/**
 * Make an empty file `a.eml` in `dir`, or `a-1.eml` and so on if that exists.
 * Looking for a free name is not enough: another run may take it in the meantime.
 */
async function claimPath(dir: string, name: string): Promise<string> {
    const { name: stem, ext } = path.parse(name);

    for (let n = 0; ; n++) {
        const candidate = path.join(dir, n ? `${stem}-${n}${ext}` : name);

        try {
            await fs.writeFile(candidate, "", { flag: "wx" });
            return candidate;
        } catch (err: any) {
            if (err.code !== "EEXIST") {
                throw err;
            }
        }
    }
}

/** Copy under another name until it is complete, then replace `dst`. */
async function copyOver(src: string, dst: string) {
    const partial = path.join(path.dirname(dst), `.${path.basename(dst)}.${process.pid}.part`);

    try {
        await fs.copyFile(src, partial);
        await fs.rename(partial, dst);
    } catch (err) {
        await fs.rm(partial, { force: true });
        throw err;
    }
}

/**
 * Move a file into `dir`, which may be on another disk, without replacing one of
 * the same name. Resolves to the new path, or to null if `src` is still there.
 */
export async function moveInto(src: string, dir: string): Promise<string | null> {
    try {
        const dst = await claimPath(dir, path.basename(src));

        try {
            await fs.rename(src, dst);
            return dst;
        } catch (err: any) {
            if (err.code !== "EXDEV") {
                await fs.rm(dst, { force: true });
                return null;
            }
        }

        try {
            await copyOver(src, dst);
        } catch {
            await fs.rm(dst, { force: true });
            return null;
        }

        await fs.unlink(src);
        return dst;
    } catch {
        return null;
    }
}

/** Rename only. Used by the unfinished code under `mailsend`; see `moveInto`. */
export async function moveFile(src: PathLike, dst: PathLike): Promise<boolean> {
    try {
        await fs.rename(src, dst);
        return true;
    } catch (err: any) {
        return false;
    }
}
