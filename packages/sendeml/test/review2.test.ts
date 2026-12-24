import assert from "node:assert";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import { takeRecipients } from "../src/message.ts";
import { compileTemplate } from "../src/template/template.ts";
import { sendeml, smtpServer } from "./helpers.ts";

const EML = "Subject: t\r\n\r\nhi\r\n";
const SENDDIR = ["senddir", "-d", "in", "-m", "out", "-s", "sender@example.com", "-r", "recipient@example.com"];

async function tmp(t: TestContext, files: Record<string, string> = {}) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sendeml-review2-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    for (const sub of ["in", "out", "failed"]) await fs.mkdir(path.join(dir, sub));
    for (const [name, data] of Object.entries(files)) await fs.writeFile(path.join(dir, name), data);
    return dir;
}

const ls = async (dir: string, sub: string) => (await fs.readdir(path.join(dir, sub))).sort();

// Root may write anywhere.
test("a directory that cannot be written to stops the run before anything is sent", { skip: process.getuid?.() === 0 }, async (t) => {
    const server = await smtpServer(t);

    for (const sub of ["out", "failed"]) {
        const dir = await tmp(t, { "in/1.eml": EML });
        await fs.chmod(path.join(dir, sub), 0o555);
        const res = await sendeml(dir, server.port, [...SENDDIR, "--failDest", "failed"]);
        assert.equal(res.code, 2, sub);
        assert.match(res.err, /Cannot write to/);
        assert.deepEqual(await ls(dir, "in"), ["1.eml"]);
    }

    assert.equal(server.connections(), 0);
});

/** Start senddir and wait until the server has the first message but has not answered. */
async function sendingFirst(t: TestContext, delay: number) {
    const server = await smtpServer(t, { delay });
    const dir = await tmp(t, { "in/1.eml": EML, "in/2.eml": EML });
    const root = path.resolve(import.meta.dirname, "..");
    const child = spawn(
        process.execPath,
        ["--import", path.join(root, "test/register.ts"), path.join(root, "src/index.ts"), ...SENDDIR],
        {
            cwd: dir,
            env: { ...process.env, SMTP_HOST: "127.0.0.1", SMTP_PORT: String(server.port), SMTP_USER: "", LOG_DIR: "log" },
            timeout: 30_000,
        }
    );
    t.after(() => child.kill("SIGKILL"));
    let err = "";
    child.stderr.on("data", (data) => (err += data));
    const ended = new Promise<{ code: number | null; signal: string | null }>((resolve) =>
        child.on("close", (code, signal) => resolve({ code, signal }))
    );
    while (server.delivered() === 0 && child.exitCode === null) await new Promise((r) => setTimeout(r, 10));
    return { server, dir, child, ended, err: () => err };
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
    test(`${signal} lets the current message finish, and is not taken twice`, async (t) => {
        const { server, dir, child, ended, err } = await sendingFirst(t, 1000);
        child.kill(signal);
        // As npx does with a Ctrl-C.
        setTimeout(() => child.kill(signal), 50);

        assert.deepEqual(await ended, { code: 1, signal: null }, err());
        assert.equal(server.delivered(), 1);
        assert.deepEqual(await ls(dir, "in"), ["2.eml"]);
        assert.deepEqual(await ls(dir, "out"), ["1.eml"]);
    });
}

test("a second signal stops at once", async (t) => {
    const { child, ended } = await sendingFirst(t, 15_000);
    child.kill("SIGINT");
    await new Promise((resolve) => setTimeout(resolve, 900));
    child.kill("SIGINT");
    assert.deepEqual(await ended, { code: null, signal: "SIGINT" });
});

test("ls shows every message that senddir would send, without control characters", async (t) => {
    const subject = Buffer.from("\x1b]0;PWN\x07\x1b[2J\nx").toString("base64");
    const dir = await tmp(t, {
        "in/1.eml": `From: a@b.c\r\nSubject: =?utf-8?B?${subject}?=\r\n\r\nhi\r\n`,
        "in/2.eml": "To: x@y.z\r\nSubject: NOFROM\r\n\r\nhi\r\n",
        "in/.3.eml": "From: a@b.c\r\nSubject: HIDDEN\r\n\r\nhi\r\n",
    });
    const res = await sendeml(dir, 1, ["ls", "-d", "in"]);
    assert.equal(res.code, 0, res.err);
    assert.match(res.out, /NOFROM/);
    assert.doesNotMatch(res.out, /HIDDEN/);
    assert.match(res.out, /\\x1b\]0;PWN\\x07/);
    assert.ok(!res.out.includes("\x1b]") && !res.out.includes("\x1b[2J") && !res.out.includes("\x07"));
});

test("send refuses an empty file", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, { "a.eml": "" });
    const res = await sendeml(dir, server.port, ["send", "-f", "a.eml", "-s", "me@example.com", "-r", "ann@example.com"]);
    assert.equal(res.code, 2);
    assert.match(res.err, /empty/);
    assert.equal(server.connections(), 0);
});

test("--headerRcpt finds and removes a Bcc behind a byte order mark", () => {
    const { eml, rcpt } = takeRecipients(Buffer.from("\ufeffBcc: s@x.com\r\nTo: a@x.com\r\n\r\nhi\r\n"));
    assert.deepEqual(rcpt, ["s@x.com", "a@x.com"]);
    assert.equal(eml.toString(), "To: a@x.com\r\n\r\nhi\r\n");
});

test("gen refuses a field in a helper that no row has", () => {
    const check = (body: string, ...rows: Record<string, unknown>[]) =>
        rows.map(compileTemplate(`From: a@example.com\n\n${body}`, undefined, rows)).map(({ text }) => text);

    for (const body of ["{{#if nme}}x{{/if}}", "{{#each nme}}x{{/each}}", "{{lookup nme 0}}", "{{#if name}}{{else if nme}}{{/if}}"]) {
        assert.throws(() => check(body, { name: "x" }), /no row has: nme/, body);
    }

    assert.deepEqual(check("{{#if nick}}{{nick}}{{else}}-{{/if}}", { nick: "x" }, { id: 1 }), ["x", "-"]);
    assert.deepEqual(check("{{#if list.length}}{{#each list as |item|}}{{#if item.a}}{{item.a}}{{/if}}{{/each}}{{/if}}", { list: [{ a: 1 }] }), ["1"]);
    assert.deepEqual(check("{{#each list}}{{#if @first}}{{#if ../name}}{{#if this}}y{{/if}}{{/if}}{{/if}}{{/each}}", { name: "n", list: ["a", "b"] }), ["y"]);
});

test("an address without a domain is refused, except postmaster", async (t) => {
    const take = (to: string) => takeRecipients(Buffer.from(`To: ${to}\r\n\r\nhi\r\n`)).rcpt;
    assert.throws(() => take("ann@x.com, bob@"), /bob@/);
    assert.deepEqual(take("Ann <ann@x.com>, Postmaster"), ["ann@x.com", "Postmaster"]);

    const server = await smtpServer(t);
    const dir = await tmp(t, { "a.eml": EML });
    const run = (...args: string[]) => sendeml(dir, server.port, ["send", "-f", "a.eml", ...args]);

    const bad = [["foo", "a@x.com"], ["a@x.com", "bob"], ["a@x.com", ""], ["a@x.com, b@x.com", "a@x.com"]];
    for (const res of await Promise.all(bad.map(([from, to]) => run("-s", from, "-r", to)))) assert.equal(res.code, 2, res.err);
    assert.equal(server.connections(), 0);

    const res = await run("-s", "", "-r", "Ann <ann@x.com>, bob@x.com", "-r", "postmaster");
    assert.equal(res.code, 0, res.err);
    assert.deepEqual(server.commands.filter((line) => /^(MAIL|RCPT)/.test(line)), [
        "MAIL FROM:<>",
        "RCPT TO:<ann@x.com>",
        "RCPT TO:<bob@x.com>",
        "RCPT TO:<postmaster>",
    ]);
});
