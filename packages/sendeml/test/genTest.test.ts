import assert from "node:assert";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import { simpleParser } from "mailparser";

import { actionGenTest, type Outside } from "../src/actions/genTest.ts";
import { defang } from "../src/corpus/feeds.ts";
import { sendeml } from "./helpers.ts";

// In pieces, or an antivirus would remove this file.
const EICAR = ["X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-", "STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"].join("");
const GTUBE = ["XJS*C4JDBQADN1.NSBN3*2IDNEN*GTUBE-", "STANDARD-ANTI-UBE-TEST-EMAIL*C.34X"].join("");

const KEY = "k3y-s3cret";
const URLS = ["https://evil.example.com/login?next=http://other.example.net/a.php", "http://192.0.2.7/x"];
/** Harmless bytes in the place of malware. */
const SAMPLES = [Buffer.from("harmless one"), Buffer.from("harmless two")];
const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const HASHES = SAMPLES.map(sha256);

type Setup = { answer?: string | null; reply?: (url: string) => string | Buffer | undefined };

/** Both services on this machine, and a person who types `answer`. */
async function setup(t: TestContext, { answer = "yes", reply }: Setup = {}) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sendeml-corpus-"));
    const out = path.join(dir, "out");
    await fs.mkdir(out);

    const requests: string[] = [];
    const server = http.createServer((req, res) => {
        const url = req.url!;
        requests.push(url);
        const params = new URL(url, "http://x").searchParams;
        const action = params.get("action");
        const index = HASHES.indexOf(params.get("hash") ?? "");
        const custom = reply?.(url);

        if (custom !== undefined) {
            res.end(custom);
        } else if (url === `/data/${KEY}/online-valid.json`) {
            const junk = [{ phish_id: "x\r\nBcc: a@b.c", url: URLS[0] }, { phish_id: 1, url: "file:///etc/passwd" }, null];
            res.end(JSON.stringify([...junk, ...URLS.map((item, i) => ({ phish_id: 100 + i, url: item }))]));
        } else if (action === "getlist") {
            res.end(JSON.stringify([{ sha256: "bad" }, ...HASHES.map((hash) => ({ md5: "m", sha256: hash }))]));
        } else if (action === "details") {
            res.end(JSON.stringify({ MD5: "m", SHA256: params.get("hash"), F_TYPE: "PE32" }));
        } else if (action === "getfile" && index >= 0) {
            res.end(SAMPLES[index]);
        } else {
            res.writeHead(403).end("no");
        }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

    const names = ["PHISHTANK_APP_KEY", "MALSHARE_API_KEY", "SENDEML_TEST_AUTHORIZED"];
    const saved = names.map((name) => process.env[name]);
    process.env.PHISHTANK_APP_KEY = process.env.MALSHARE_API_KEY = KEY;
    process.env.SENDEML_TEST_AUTHORIZED = "the lab of the tests";

    let printed = "";
    for (const method of ["log", "error"] as const) {
        t.mock.method(console, method, (...args: unknown[]) => void (printed += `${args.join(" ")}\n`));
    }

    t.after(async () => {
        server.close();
        server.closeAllConnections();
        names.forEach((name, i) => (saved[i] === undefined ? delete process.env[name] : (process.env[name] = saved[i])));
        await fs.rm(dir, { recursive: true, force: true });
    });

    const questions: string[] = [];
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const outside: Outside = {
        phishtankUrl: url,
        malshareUrl: url,
        cacheDir: path.join(dir, "cache"),
        logDir: path.join(dir, "log"),
        ask: async (question) => {
            questions.push(question);
            assert.deepEqual(requests, [], "asked before anything is downloaded");
            return answer;
        },
    };

    const run = async (options: object) => {
        printed = "";
        const defaults = { count: 10, sender: "s@example.com", rcpt: "r@example.com", out };
        await actionGenTest({ ...defaults, ...options }, outside);
        const code = process.exitCode ?? 0;
        // The test process must not end with it.
        process.exitCode = undefined;
        assert.ok(!printed.includes(KEY), "the key is never shown");
        return { code, printed };
    };

    /** The messages, each checked for what all of them must have. */
    const read = async () => {
        const files = (await fs.readdir(out)).sort();
        return Promise.all(
            files.map(async (name) => {
                const raw = await fs.readFile(path.join(out, name), "utf8");
                const mail = await simpleParser(raw);
                assert.ok(mail.headers.get("x-sendeml-test"), name);
                assert.match(mail.subject!, /^\[SECURITY TEST\] /);
                assert.match(mail.text!, /^\*\*\* SECURITY TEST \*\*\*/);
                assert.ok(!raw.includes(KEY));
                return { raw, mail, text: mail.text!, reason: mail.headers.get("x-sendeml-test") };
            })
        );
    };

    return { dir, out, requests, questions, run, read };
}

test("EICAR and GTUBE have the exact strings, and need no network", async (t) => {
    const { run, read, requests } = await setup(t);
    assert.equal((await run({ eicar: true, gtube: true })).code, 0);

    const [eicar, gtube] = await read();
    assert.equal(eicar.mail.attachments[0].filename, "eicar.com.txt");
    assert.equal(eicar.mail.attachments[0].content.toString(), EICAR);
    assert.equal(EICAR.length, 68);
    // On a line of its own, and not changed by an encoding.
    assert.ok(gtube.raw.split("\r\n").includes(GTUBE));
    assert.deepEqual([eicar.reason, gtube.reason], ["eicar", "gtube"]);
    assert.deepEqual(requests, []);
});

test("no source file has a test string in one piece", async () => {
    const src = path.join(import.meta.dirname, "../src/corpus/standards.ts");
    const text = await fs.readFile(src, "utf8");
    assert.ok(!text.includes(EICAR.slice(28)) && !text.includes(GTUBE));
});

test("phishing URLs are defanged, and entries that make no sense are left out", async (t) => {
    const { run, read } = await setup(t);
    const { code, printed } = await run({ phishtank: true });
    assert.equal(code, 0);
    assert.doesNotMatch(printed, /Warning/);

    const mails = await read();
    assert.deepEqual(mails.map((item) => item.reason), ["phishtank 100", "phishtank 101"]);
    assert.match(mails[0].text, /hxxps:\/\/evil\[\.\]example\[\.\]com\/login\?next=hxxp:\/\/other\[\.\]example/);
    for (const { text } of mails) assert.doesNotMatch(text, /https?:|\w\.(com|net|php)/i);
});

test("--live-urls writes the real URLs and warns", async (t) => {
    const { run, read } = await setup(t);
    const { code, printed } = await run({ phishtank: true, liveUrls: true, count: 1 });
    assert.equal(code, 0);
    assert.equal(printed.match(/Warning/g)?.length, 1);
    const mails = await read();
    assert.equal(mails.length, 1, "--count");
    assert.ok(mails[0].text.includes(URLS[0]));
});

test("defang", () => {
    assert.equal(defang("HTTP://a.b/?u=https://c.d"), "hxxp://a[.]b/?u=hxxps://c[.]d");
});

test("MalShare attaches the hash, and never asks for the sample", async (t) => {
    const { run, read, requests, questions } = await setup(t);
    assert.equal((await run({ malshare: true })).code, 0);

    const mails = await read();
    assert.deepEqual(mails.map((item) => item.reason), HASHES.map((hash) => `malshare ${hash}`));
    const [file] = mails[0].mail.attachments;
    assert.deepEqual(JSON.parse(file.content.toString()), {
        source: "MalShare",
        sha256: HASHES[0],
        md5: "m",
        type: "PE32",
    });
    assert.ok(mails[0].text.includes(HASHES[0]));
    assert.ok(!requests.some((url) => url.includes("getfile")));
    assert.deepEqual(questions, []);
});

test("--live-samples attaches the sample after a yes, privately and on record", async (t) => {
    const { run, read, out, dir, questions } = await setup(t);
    const { code, printed } = await run({ malshare: true, liveSamples: true });
    assert.equal(code, 0, printed);
    assert.match(questions[0], /Up to 10 samples of REAL MALWARE/);
    assert.match(questions[0], /the lab of the tests/);

    const mails = await read();
    assert.deepEqual(mails.map(({ mail }) => mail.attachments[0].content), SAMPLES);
    for (const name of await fs.readdir(out)) {
        assert.equal((await fs.stat(path.join(out, name))).mode & 0o777, 0o600);
    }
    const entry = JSON.parse(await fs.readFile(path.join(dir, "log", "live-samples.log"), "utf8"));
    assert.deepEqual([entry.authorization, entry.hashes], ["the lab of the tests", HASHES]);
});

for (const [name, answer, authorized] of [
    ["the variable", "yes", ""],
    ["a terminal", null, "lab"],
    ["the exact word", "y", "lab"],
    ["any answer", "", "lab"],
] as const) {
    test(`--live-samples without ${name} downloads and writes nothing`, async (t) => {
        const { run, out, requests } = await setup(t, { answer });
        process.env.SENDEML_TEST_AUTHORIZED = authorized;
        assert.equal((await run({ malshare: true, liveSamples: true, eicar: true })).code, 2);
        assert.deepEqual(await fs.readdir(out), []);
        assert.deepEqual(requests, []);
    });
}

test("--live-samples stops if the record cannot be written, or the bytes are not the sample", async (t) => {
    const blocked = await setup(t);
    await fs.writeFile(path.join(blocked.dir, "log"), "a file");
    assert.equal((await blocked.run({ malshare: true, liveSamples: true })).code, 2);
    assert.ok(!blocked.requests.some((url) => url.includes("getfile")));
    assert.deepEqual(await fs.readdir(blocked.out), []);
});

test("an error page in place of a sample is not attached", async (t) => {
    const { run, out } = await setup(t, { reply: (url) => (url.includes("getfile") ? "over quota" : undefined) });
    const { code, printed } = await run({ malshare: true, liveSamples: true });
    assert.equal(code, 2);
    assert.match(printed, /did not send the sample/);
    assert.deepEqual(await fs.readdir(out), []);
});

test("an index is downloaded once an hour, and a refusal is not kept", async (t) => {
    let answer: string | undefined = "Invalid key";
    const { run, out, dir, requests } = await setup(t, { reply: () => answer });
    const again = async () => {
        await fs.rm(out, { recursive: true });
        await fs.mkdir(out);
        return run({ phishtank: true });
    };

    const refused = await again();
    assert.equal(refused.code, 2);
    assert.match(refused.printed, /key may be wrong/);

    answer = undefined;
    assert.equal((await again()).code, 0);
    assert.equal((await again()).code, 0);
    assert.equal(requests.length, 2);

    const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fs.utimes(path.join(dir, "cache", "phishtank.json"), old, old);
    assert.equal((await again()).code, 0);
    assert.equal(requests.length, 3);
});

test("a missing key and options that make no sense exit 2", async (t) => {
    const { run, out, requests } = await setup(t);
    for (const [options, message] of [
        [{}, /at least one/],
        [{ eicar: true, liveUrls: true }, /--phishtank/],
        [{ eicar: true, liveSamples: true }, /--malshare/],
        [{ eicar: true, rcpt: "a@example.com, b@example.com" }, /Not a single address/],
        [{ eicar: true, sender: "a@example.com\r\nBcc: b@example.com" }, /Not a single address/],
    ] as const) {
        const { code, printed } = await run(options);
        assert.equal(code, 2);
        assert.match(printed, message);
    }

    delete process.env.PHISHTANK_APP_KEY;
    assert.match((await run({ phishtank: true })).printed, /PHISHTANK_APP_KEY is not set/);
    delete process.env.MALSHARE_API_KEY;
    assert.match((await run({ malshare: true })).printed, /MALSHARE_API_KEY is not set/);
    assert.deepEqual(await fs.readdir(out), []);
    assert.deepEqual(requests, []);
});

test("the real command refuses --live-samples without a terminal", async (t) => {
    const { dir, out } = await setup(t);
    // No address is reached: the refusal comes first.
    const args = ["gen-test", "--malshare", "--live-samples", "-o", "out"];
    const res = await sendeml(dir, 1, args, {}, "yes\n");
    assert.equal(res.code, 2);
    assert.match(res.err, /confirmed at a terminal/);
    assert.deepEqual(await fs.readdir(out), []);

    const ok = await sendeml(dir, 1, ["gen-test", "--eicar", "--gtube", "-o", "out"]);
    assert.equal(ok.code, 0, ok.err);
    assert.deepEqual(await fs.readdir(out), ["0001.eml", "0002.eml"]);
});
