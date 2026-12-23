import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import type { TestContent } from "./message.js";

export type FeedOptions = {
    /** Without a final slash. */
    url: string;
    key: string;
    count: number;
    cacheDir: string;
};

const CACHE_MS = 60 * 60 * 1000;

/** The URL contains the key, so it must not appear in any error. */
async function download(service: string, url: string): Promise<Buffer> {
    let res: Response;

    try {
        // PhishTank asks for a User-Agent of this form.
        res = await fetch(url, {
            headers: { "User-Agent": "phishtank/sendeml" },
            signal: AbortSignal.timeout(120_000),
        });

        if (res.ok) {
            return Buffer.from(await res.arrayBuffer());
        }
    } catch (err: any) {
        throw new Error(`Cannot read from ${service}: ${err.cause?.code ?? err.name}`);
    }

    throw new Error(`${service} answered with status ${res.status}`);
}

function parseList(service: string, data: Buffer): unknown[] {
    let list: unknown;

    try {
        list = JSON.parse(data.toString());
    } catch {
        // Reported below. Both services explain a wrong key in plain text.
    }

    if (!Array.isArray(list)) {
        throw new Error(`${service} did not answer with a list. The key may be wrong, or its limit reached.`);
    }

    return list;
}

/** The index of a feed, downloaded at most once an hour. */
async function readIndex(service: string, url: string, cacheDir: string): Promise<unknown[]> {
    const file = path.join(cacheDir, `${service.toLowerCase()}.json`);

    try {
        const { mtimeMs } = await fs.stat(file);
        if (Math.abs(Date.now() - mtimeMs) < CACHE_MS) {
            return parseList(service, await fs.readFile(file));
        }
    } catch {
        // Not there, or damaged.
    }

    const data = await download(service, url);
    const list = parseList(service, data);
    const partial = `${file}.${process.pid}.part`;

    await fs.mkdir(cacheDir, { recursive: true });
    await fs.writeFile(partial, data, { mode: 0o600 });
    await fs.rename(partial, file);

    return list;
}

/** Readable, but nothing a mail program turns into a link. */
export function defang(url: string): string {
    return url.replace(/http(s?):/gi, "hxxp$1:").replaceAll(".", "[.]");
}

export async function phishtank(options: FeedOptions, live: boolean): Promise<TestContent[]> {
    const { url, key, count, cacheDir } = options;
    const index = `${url}/data/${encodeURIComponent(key)}/online-valid.json`;
    const contents: TestContent[] = [];

    for (const entry of (await readIndex("PhishTank", index, cacheDir)) as any[]) {
        if (contents.length >= count) {
            break;
        }

        const id = String(entry?.phish_id);
        const target = URL.parse(String(entry?.url));

        if (!/^\d+$/.test(id) || !target || !/^https?:$/.test(target.protocol)) {
            continue;
        }

        contents.push({
            reason: `phishtank ${id}`,
            title: `Known phishing URL, PhishTank ${id}`,
            text: `PhishTank id: ${id}\nKnown phishing URL, do not open:\n\n${live ? target.href : defang(target.href)}`,
        });
    }

    return contents;
}

/** The value of `name`, however the service writes its capitals. */
function field(entry: unknown, name: string): string | undefined {
    if (typeof entry !== "object" || entry === null) {
        return undefined;
    }
    const value = Object.entries(entry).find(([key]) => key.toLowerCase() === name)?.[1];
    return typeof value === "string" ? value : undefined;
}

/** The newest hashes, without any sample. */
export async function malshareHashes({ url, key, count, cacheDir }: FeedOptions): Promise<string[]> {
    const index = `${url}/api.php?api_key=${encodeURIComponent(key)}&action=getlist`;
    const list = await readIndex("MalShare", index, cacheDir);
    const hashes = list.map((entry) => field(entry, "sha256")?.toLowerCase() ?? "");

    return hashes.filter((hash) => /^[0-9a-f]{64}$/.test(hash)).slice(0, count);
}

/** A message about one hash. With `live` the malware itself is attached. */
export async function malshare({ url, key }: FeedOptions, hash: string, live: boolean): Promise<TestContent> {
    const call = (action: string) =>
        download("MalShare", `${url}/api.php?api_key=${encodeURIComponent(key)}&action=${action}&hash=${hash}`);
    const about = { reason: `malshare ${hash}`, title: "Known malware hash, MalShare" };

    if (live) {
        const sample = await call("getfile");

        // Also catches an error message in place of the file.
        if (createHash("sha256").update(sample).digest("hex") !== hash) {
            throw new Error(`MalShare did not send the sample ${hash}`);
        }

        return {
            ...about,
            title: "LIVE MALWARE sample, MalShare",
            text: `The attachment is REAL MALWARE. Do not open it.\nSHA-256:\n${hash}`,
            attachment: { filename: `${hash}.bin`, content: sample, contentType: "application/octet-stream" },
        };
    }

    let details: unknown;

    try {
        details = JSON.parse((await call("details")).toString());
    } catch (err: any) {
        throw err instanceof SyntaxError ? new Error(`MalShare sent no details of ${hash}`) : err;
    }

    const info = {
        source: "MalShare",
        sha256: hash,
        sha1: field(details, "sha1"),
        md5: field(details, "md5"),
        type: field(details, "f_type"),
    };

    return {
        ...about,
        text: `The hash of known malware. The malware itself is not attached.\nSHA-256:\n${hash}`,
        attachment: {
            filename: "sample.json",
            content: Buffer.from(JSON.stringify(info, null, 2)),
            contentType: "application/json",
        },
    };
}
