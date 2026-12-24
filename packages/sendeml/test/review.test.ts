import assert from "node:assert";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import { takeRecipients } from "../src/message.ts";
import { compileTemplate } from "../src/template/template.ts";
import { sendeml, smtpServer } from "./helpers.ts";

const EML = "Subject: t\r\n\r\nhi\r\n";
const SENDDIR = ["senddir", "-d", "in", "-m", "out", "-s", "sender@example.com", "-r", "recipient@example.com"];
const HSEND = ["hsenddir", "-d", "in", "-m", "out"];

async function tmp(t: TestContext, files: Record<string, string | Buffer> = {}) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sendeml-review-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    for (const sub of ["in", "out", "failed"]) await fs.mkdir(path.join(dir, sub));
    for (const [name, data] of Object.entries(files)) await fs.writeFile(path.join(dir, name), data);
    return dir;
}

const ls = async (dir: string, sub: string) => (await fs.readdir(path.join(dir, sub))).sort();

function queueFile(eml: string, from = "ann"): Buffer {
    const addr = (user: string) => ({ user, host: "example.com" });
    const head = Buffer.from(
        JSON.stringify({ queue_time: 1700000000000, rcpt_to: [addr("bob")], mail_from: addr(from) })
    );
    const len = Buffer.alloc(4);
    len.writeUInt32BE(head.length);
    return Buffer.concat([len, head, Buffer.from(eml, "latin1")]);
}

test("hsenddir sends the dots of a queue file as Haraka would", async (t) => {
    const server = await smtpServer(t);
    // As Haraka stores it: ready for the wire, so a leading dot is doubled already.
    const stored = "Subject: t\r\n\r\n..one\r\n....three\r\n..\r\na..b\r\n\xe9\r\n";
    const dir = await tmp(t, { "in/1_1_0_1_u_1_host": queueFile(stored) });

    const res = await sendeml(dir, server.port, HSEND);

    assert.equal(res.code, 0, res.err);
    assert.equal(server.messages[0].toString("latin1"), stored);
});

test("senddir stops when the server refuses the sender for good", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, { "in/1.eml": EML, "in/2.eml": EML });

    const res = await sendeml(dir, server.port, [...SENDDIR, "--failDest", "failed", "-s", "bad@example.com"]);

    assert.equal(res.code, 1);
    assert.match(res.err, /Stopped: the sender was refused/);
    assert.match(res.out, /0 sent, 0 temporary, 0 permanent, 2 not tried/);
    assert.deepEqual(await ls(dir, "in"), ["1.eml", "2.eml"]);
    assert.deepEqual(await ls(dir, "failed"), []);
});

test("hsenddir goes on after a refused sender, because each message has its own", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, { "in/1": queueFile(EML, "bad"), "in/2": queueFile(EML) });

    const res = await sendeml(dir, server.port, [...HSEND, "--failDest", "failed"]);

    assert.match(res.out, /1 sent, 0 temporary, 1 permanent/);
    assert.deepEqual(await ls(dir, "failed"), ["1"]);
});

test("senddir leaves hidden files and refuses empty ones", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, { "in/1.eml": EML, "in/.gitkeep": "", "in/.DS_Store": "x", "in/empty.eml": "" });

    const res = await sendeml(dir, server.port, SENDDIR);

    assert.equal(res.code, 1);
    assert.match(res.err, /empty/i);
    assert.match(res.out, /1 sent, 0 temporary, 0 permanent, 1 unusable/);
    assert.equal(server.delivered(), 1);
    assert.deepEqual(await ls(dir, "in"), [".DS_Store", ".gitkeep", "empty.eml"]);
});

test("--headerRcpt refuses a message with a recipient it cannot read", async (t) => {
    const take = (header: string) => takeRecipients(Buffer.from(`${header}\r\n\r\nhi\r\n`)).rcpt;

    assert.throws(() => take("To: bob, ok@x.com"), /bob/);
    assert.throws(() => take("To: ok@x.com\r\nBcc: Carol"), /Carol/);
    assert.throws(() => take("To: <>, ok@x.com"), /To/);
    assert.deepEqual(take("To: undisclosed-recipients:;\r\nCc:\r\nBcc: ok@x.com,"), ["ok@x.com"]);

    const server = await smtpServer(t);
    const dir = await tmp(t, { "in/1.eml": "To: bob, ok@x.com\r\n\r\nhi\r\n" });
    const res = await sendeml(dir, server.port, ["senddir", "-d", "in", "-m", "out", "-s", "me@x.com", "--headerRcpt"]);
    assert.equal(res.code, 1);
    assert.equal(server.delivered(), 0);
    assert.deepEqual(await ls(dir, "in"), ["1.eml"]);
});

const lockName = (pid: number | undefined, host = os.hostname()) => `.sendeml-${encodeURIComponent(host)}-${pid}.lock`;

test("a second run on the same directory sends nothing", async (t) => {
    const server = await smtpServer(t);
    const lock = lockName(process.pid);
    const dir = await tmp(t, { "in/1": queueFile(EML), [`in/${lock}`]: "" });

    for (const args of [HSEND, SENDDIR]) {
        const res = await sendeml(dir, server.port, args);
        assert.equal(res.code, 2, args[0]);
        assert.ok(res.err.includes(lock), res.err);
    }
    assert.equal(server.connections(), 0);
    assert.deepEqual(await ls(dir, "in"), [lock, "1"]);
});

test("a lock from another machine counts, since nobody can tell whether it is in use", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, { "in/1": queueFile(EML), [`in/${lockName(1, "elsewhere")}`]: "" });
    assert.equal((await sendeml(dir, server.port, HSEND)).code, 2);
    assert.equal(server.delivered(), 0);
});

test("a lock left behind by a crash or a restart does not stop the next run", async (t) => {
    const server = await smtpServer(t);
    const dead = spawnSync(process.execPath, ["-e", ""]).pid;
    const reused = lockName(process.pid);
    const dir = await tmp(t, { "in/1": queueFile(EML), [`in/${lockName(dead)}`]: "", [`in/${reused}`]: "" });
    // Older than this machine's last start, so the process of that number is another one.
    await fs.utimes(path.join(dir, "in", reused), 1, 1);

    const res = await sendeml(dir, server.port, HSEND);

    assert.equal(res.code, 0, res.err);
    assert.equal(server.delivered(), 1);
    assert.deepEqual(await ls(dir, "in"), []);
});

test("overlapping runs send every message at most once", async (t) => {
    const server = await smtpServer(t, { delay: 25 });
    const files = Array.from({ length: 60 }, (_, i) => [`in/${i}.eml`, `Subject: n${i}\r\n\r\nhi\r\n`]);
    const dir = await tmp(t, Object.fromEntries(files));

    await Promise.all([1, 2, 3].map(() => sendeml(dir, server.port, SENDDIR)));
    // All of them may have given way to each other.
    await sendeml(dir, server.port, SENDDIR);

    const subjects = server.messages.map((m) => m.toString().split("\r\n")[0]);
    assert.equal(subjects.length, 60);
    assert.equal(new Set(subjects).size, 60);
    assert.deepEqual(await ls(dir, "in"), []);
});

test("gen-test takes an address with a name, and refuses what is not an address", async (t) => {
    const dir = await tmp(t);
    const args = ["gen-test", "--gtube", "-o", "out"];

    for (const bad of [["-s", "foo"], ["-r", "foo"], ["-r", "Me <foo>"], ["-s", ""]]) {
        const res = await sendeml(dir, 1, [...args, ...bad]);
        assert.equal(res.code, 2, bad.join(" "));
        assert.deepEqual(await ls(dir, "out"), []);
    }

    const res = await sendeml(dir, 1, [...args, "-s", "Me <me@x.com>", "-r", "You <you@x.com>"]);
    assert.equal(res.code, 0, res.err);
    const eml = await fs.readFile(path.join(dir, "out", "0001.eml"), "utf8");
    assert.match(eml, /^From: sendeml security test <me@x\.com>\r$/m);
    assert.match(eml, /^To: you@x\.com\r$/m);
});

test("a field may have the name of a Handlebars helper", () => {
    const render = (body: string, row: object) =>
        compileTemplate(`From: a@example.com\n\n${body}`)(row as Record<string, unknown>, 0).text;

    for (const name of ["log", "if", "each", "with", "unless", "lookup"]) {
        assert.equal(render(`[{{${name}}}] [{{{${name}}}}]`, { [name]: "x" }), "[x] [x]", name);
        assert.throws(() => render(`{{${name}}}`, {}), /Row 1: .*not defined/, name);
    }
    assert.equal(render("{{#each list}}{{log}}{{/each}}", { list: [{ log: "a" }, { log: "b" }] }), "ab");
    assert.equal(render("{{#each list as |log|}}{{log}}{{/each}}", { list: ["a", "b"] }), "ab");
    // The helpers themselves still work.
    assert.equal(render("{{#if a}}{{lookup b 0}}{{/if}}", { a: 1, b: ["x"] }), "x");
});

test("gen refuses a null anywhere in the data", async (t) => {
    const template = "From: a@example.com\nTo: {{email}}\n\nhi\n";
    for (const [extra, where] of [
        [{ u: { email: null } }, "u.email"],
        [{ list: [{ a: 1 }, { a: null }] }, "list.1.a"],
        [{ list: [null] }, "list.0"],
    ] as const) {
        const rows = [{ email: "r@example.com" }, { email: "r@example.com", ...extra }];
        const dir = await tmp(t, { "t.txt": template, "rows.json": JSON.stringify(rows) });
        const res = await sendeml(dir, 1, ["gen", "-t", "t.txt", "-j", "rows.json", "-o", "out"]);
        assert.equal(res.code, 2, where);
        assert.ok(res.err.includes(`Row 2: ${where} is null`), res.err);
        assert.deepEqual(await ls(dir, "out"), []);
    }
});

test("gen and gen-test write to the working directory, and leave no log folder", async (t) => {
    const dir = await tmp(t, { "t.txt": "From: a@example.com\n\nhi\n", "rows.json": "[{}]" });
    const unset = { LOG_DIR: undefined };

    const gen = await sendeml(path.join(dir, "out"), 1, ["gen", "-t", "../t.txt", "-j", "../rows.json", "-o", "."], unset);
    assert.equal(gen.code, 0, gen.err);
    assert.deepEqual(await ls(dir, "out"), ["0001.eml"]);

    const genTest = await sendeml(path.join(dir, "failed"), 1, ["gen-test", "--gtube", "-o", "."], unset);
    assert.equal(genTest.code, 0, genTest.err);
    assert.deepEqual(await ls(dir, "failed"), ["0001.eml"]);
});

test("ls lists messages with an empty or unusual From and To", async (t) => {
    const dir = await tmp(t, {
        "in/1.eml": "From: a@b.c\r\nTo:\r\nSubject: one\r\n\r\nhi\r\n",
        "in/2.eml": "From:\r\nTo: x@y.z\r\nSubject: two\r\n\r\nhi\r\n",
        "in/3.eml": "From: a@b.c\r\nTo: undisclosed-recipients:;\r\nSubject: three\r\n\r\nhi\r\n",
        "in/4.eml": "From: a@b.c\r\nTo:\r\nTo:\r\nSubject: four\r\n\r\nhi\r\n",
    });
    const res = await sendeml(dir, 1, ["ls", "-d", "in"]);
    assert.equal(res.code, 0, res.err);
    for (const subject of ["one", "three", "four"]) assert.ok(res.out.includes(subject), subject);
    assert.doesNotMatch(res.out, /undefined/);
});

test("hview shows the whole message, and no control characters", async (t) => {
    const body = `${"x".repeat(30_000)}THE END`;
    const dir = await tmp(t, { "in/1_1_0_1_u_1_host": queueFile(`Subject: t\r\n\r\n${body}\r\n..dot \x1b[2J\r\n`) });
    const res = await sendeml(dir, 1, ["hview", "-f", "in/1_1_0_1_u_1_host"]);
    assert.equal(res.code, 0, res.err);
    assert.ok(res.out.includes(body));
    assert.match(res.out, /ann@example\.com/);
    assert.match(res.out, /^\.dot \\x1b\[2J$/m);
});
