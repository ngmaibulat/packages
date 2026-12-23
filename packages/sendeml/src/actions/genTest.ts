import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";

import { malshare, malshareHashes, phishtank, type FeedOptions } from "../corpus/feeds.js";
import { testMessage, type TestContent } from "../corpus/message.js";
import { eicar, gtube } from "../corpus/standards.js";
import { logDir } from "../logger.js";
import { compose, isAddress, parseAddresses } from "../template/compose.js";
import { checkOutDir, writeMessages } from "../utils/outdir.js";

import type { genTestOptions } from "../types.js";

/** What the tests replace: the services and the person at the terminal. */
export type Outside = {
    phishtankUrl: string;
    malshareUrl: string;
    cacheDir: string;
    logDir: string;
    /** The answer typed at a terminal, or null if there is no terminal. */
    ask: (question: string) => Promise<string | null>;
};

async function askAtTerminal(question: string): Promise<string | null> {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
        return null;
    }

    const terminal = createInterface({ input: process.stdin, output: process.stdout });

    try {
        return await terminal.question(question);
    } finally {
        terminal.close();
    }
}

const real: Outside = {
    phishtankUrl: "https://data.phishtank.com",
    malshareUrl: "https://malshare.com",
    cacheDir: path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), "sendeml"),
    logDir: path.resolve(logDir),
    ask: askAtTerminal,
};

function needEnv(name: string, why: string): string {
    const value = process.env[name]?.trim();

    if (!value) {
        throw new Error(`${name} is not set. ${why}`);
    }

    return value;
}

function checkOptions(options: genTestOptions) {
    if (!options.eicar && !options.gtube && !options.phishtank && !options.malshare) {
        throw new Error("Give at least one of --eicar, --gtube, --phishtank, --malshare");
    }
    if (options.liveUrls && !options.phishtank) {
        throw new Error("--live-urls belongs to --phishtank");
    }
    if (options.liveSamples && !options.malshare) {
        throw new Error("--live-samples belongs to --malshare");
    }
}

/** The address in `value`, without a name. */
function singleAddress(value: string): string {
    const addresses = /[\r\n]/.test(value) ? [] : parseAddresses(value);

    if (addresses.length !== 1 || !isAddress(addresses[0].address)) {
        throw new Error(`Not a single address: ${value}`);
    }

    return addresses[0].address;
}

/** Three separate things have to be there before any malware is downloaded. */
async function authorize({ count, out }: genTestOptions, ask: Outside["ask"]): Promise<string> {
    const authorization = needEnv("SENDEML_TEST_AUTHORIZED", "It must say whose lab the live samples are for.");
    const answer = await ask(
        `Up to ${count} samples of REAL MALWARE will be written to ${out}.\n` +
            `Authorised by: ${authorization}\n` +
            "Use them only in an isolated lab that you own. Type yes to go on: "
    );

    if (answer === null) {
        throw new Error("--live-samples must be confirmed at a terminal");
    }
    if (answer.trim() !== "yes") {
        throw new Error("Not confirmed, so nothing was downloaded or written");
    }

    return authorization;
}

/** Written before the samples, and synchronously: without a record there are none. */
function record(dir: string, authorization: string, out: string, hashes: string[]) {
    const entry = { timestamp: new Date().toISOString(), authorization, out: path.resolve(out), hashes };
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, "live-samples.log"), `${JSON.stringify(entry)}\n`, { mode: 0o600 });
}

async function build(options: genTestOptions, outside: Outside): Promise<Buffer[]> {
    checkOptions(options);
    const sender = singleAddress(options.sender);
    const rcpt = singleAddress(options.rcpt);
    await checkOutDir(options.out);

    const { count } = options;
    const { cacheDir } = outside;
    // Both before anything is downloaded.
    const phishKey = options.phishtank && needEnv("PHISHTANK_APP_KEY", "PhishTank gives one to registered users.");
    const malwareKey = options.malshare && needEnv("MALSHARE_API_KEY", "MalShare gives one to registered users.");
    const authorization = options.liveSamples ? await authorize(options, outside.ask) : undefined;

    const contents: TestContent[] = [];

    if (options.eicar) {
        contents.push(eicar());
    }

    if (options.gtube) {
        contents.push(gtube());
    }

    if (phishKey) {
        const feed: FeedOptions = { url: outside.phishtankUrl, key: phishKey, count, cacheDir };
        contents.push(...(await phishtank(feed, Boolean(options.liveUrls))));
    }

    if (malwareKey) {
        const feed: FeedOptions = { url: outside.malshareUrl, key: malwareKey, count, cacheDir };
        const hashes = await malshareHashes(feed);

        if (authorization !== undefined) {
            record(outside.logDir, authorization, options.out, hashes);
        }

        // One at a time, to go easy on the service.
        for (const hash of hashes) {
            contents.push(await malshare(feed, hash, authorization !== undefined));
        }
    }

    if (contents.length === 0) {
        throw new Error("The feeds had nothing to use, so there is nothing to write");
    }

    return Promise.all(contents.map((content) => compose(testMessage(content, sender, rcpt))));
}

/** Writes messages, never sends them. */
export async function actionGenTest(options: genTestOptions, outside: Outside = real) {
    let messages: Buffer[];

    try {
        messages = await build(options, outside);
    } catch (err: any) {
        console.error(err.message);
        process.exitCode = 2;
        return;
    }

    await writeMessages(options.out, messages, options.liveSamples ? 0o600 : undefined);

    if (options.liveUrls) {
        console.error("Warning: these messages have live phishing links. Send them only to a monitored test mailbox.");
    }
    if (options.liveSamples) {
        console.error("Warning: these messages have live malware. Keep them inside your isolated lab.");
    }
}
