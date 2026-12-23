import type { Stats } from "node:fs";

export type Events = "create" | "change" | "delete" | "all";

export const possibleEvents: Events[] = ["create", "change", "delete", "all"];

/** Only the parts of fs.Stats used for placeholder substitution. */
export type StatsLike = Pick<Stats, "size" | "mtime">;

export function getExtensions(ext: string | undefined): string[] {
    if (ext) {
        return ext.split(",");
    }

    return [];
}

/** `-r`: how many times to run, 0 for ever. Throws on anything else. */
export function getRuns(value: string): number {
    if (!/^\d+$/.test(value)) {
        throw new Error("must be a whole number, 0 or more");
    }

    return Number(value);
}

/** `-p`: seconds, fractions allowed. Throws on anything else. */
export function getPause(value: string): number {
    const seconds = value.trim() === "" ? NaN : Number(value);

    if (!Number.isFinite(seconds) || seconds < 0) {
        throw new Error("must be a number of seconds, 0 or more");
    }

    return seconds;
}

/**
 * Parse the --monevents list.
 *
 * Throws on an unknown event; the CLI turns that into a message and exit code 2.
 */
export function getEvents(events: string | undefined): Events[] {
    if (!events) {
        return ["all"];
    }

    const list = events.split(",");

    for (const ev of list) {
        const allowed = possibleEvents.includes(ev as Events);

        if (!allowed) {
            throw new Error(`Invalid event: ${ev}`);
        }
    }

    return list as Events[];
}

/** Substitute %path, %size and %mtime into the wrapped command's args. */
export function replaceArgs(
    args: string[],
    path: string,
    stats: StatsLike | undefined
): string[] {
    const values: Record<string, string> = { "%path": path };

    if (stats) {
        values["%size"] = stats.size.toString();
        values["%mtime"] = stats.mtime.toString();
    }

    // One pass with a function: a file name may contain `$&` or `%size`.
    return args.map((arg) => arg.replace(/%(?:path|size|mtime)/g, (name) => values[name] ?? name));
}
