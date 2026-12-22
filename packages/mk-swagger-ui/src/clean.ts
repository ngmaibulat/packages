import fs from "node:fs/promises";
import path from "node:path";

import { MARKER, REPOS } from "./clone";

export interface CleanResult {
    removed: string[];
    /** Left alone, because `get` did not create them. */
    skipped: string[];
}

async function exists(target: string): Promise<boolean> {
    try {
        await fs.stat(target);
        return true;
    } catch {
        return false;
    }
}

/**
 * Remove the directories `get` cloned.
 *
 * `./scalar` or `./swagger-ui` may just as well be the user's own work, so only
 * a directory with the marker is removed. `force` goes by the name alone, for
 * clones made before there was a marker.
 */
export async function clean(cwd = process.cwd(), force = false): Promise<CleanResult> {
    const result: CleanResult = { removed: [], skipped: [] };

    for (const { dir } of Object.values(REPOS)) {
        const target = path.join(cwd, dir);

        if (!(await exists(target))) {
            continue;
        }

        if (!force && !(await exists(path.join(target, MARKER)))) {
            result.skipped.push(dir);
            continue;
        }

        await fs.rm(target, { recursive: true, force: true });
        result.removed.push(dir);
    }

    return result;
}
