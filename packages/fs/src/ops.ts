import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PathLike } from 'node:fs'

/**
 * Rename, or copy and delete when `dst` is on another disk. Resolves to false if
 * that failed; `src` is then still complete.
 */
export async function moveFile(src: PathLike, dst: PathLike): Promise<boolean> {
    try {
        await fs.rename(src, dst)
        return true
    } catch (err: any) {
        if (err.code !== 'EXDEV') {
            return false
        }
    }

    const from = toPath(src)
    const to = toPath(dst)
    // Under another name until it is complete, so that `dst` is never half a file.
    const partial = path.join(path.dirname(to), `.${path.basename(to)}.${process.pid}-${Date.now()}.part`)

    try {
        // cp would create the directory, which a rename does not.
        await fs.access(path.dirname(to))
        await fs.cp(from, partial, {
            recursive: true,
            preserveTimestamps: true,
            verbatimSymlinks: true,
            errorOnExist: true,
            force: false,
        })
        await fs.rename(partial, to)
    } catch {
        await fs.rm(partial, { recursive: true, force: true }).catch(() => {})
        return false
    }

    try {
        await fs.rm(from, { recursive: true })
        return true
    } catch {
        return false
    }
}

function toPath(value: PathLike): string {
    return value instanceof URL ? fileURLToPath(value) : value.toString()
}
