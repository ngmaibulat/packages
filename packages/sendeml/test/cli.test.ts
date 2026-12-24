import assert from "node:assert";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import { moveInto } from "../src/utils/dir.ts";
import { closedPort, sendeml, smtpServer } from "./helpers.ts";

/** "café" in Latin-1 is not valid UTF-8; the last bytes are plain 8-bit data. */
const LATIN1 = Buffer.concat([
    Buffer.from("Content-Type: text/plain; charset=iso-8859-1\r\nSubject: t\r\n\r\ncaf"),
    Buffer.from([0xe9, 0x0d, 0x0a, 0x80, 0xff, 0xfe, 0x0d, 0x0a]),
]);

async function tmp(t: TestContext) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sendeml-cli-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    await fs.mkdir(path.join(dir, "in"));
    await fs.mkdir(path.join(dir, "out"));
    return dir;
}

/** `rcpts` in the envelope of a Haraka queue file holding `eml`. */
function queueFile(rcpts: string[], eml: Buffer): Buffer {
    const head = Buffer.from(
        JSON.stringify({
            queue_time: 1700000000000,
            rcpt_to: rcpts.map((user) => ({ user, host: "example.com" })),
            mail_from: { user: "from", host: "example.com" },
        })
    );
    const len = Buffer.alloc(4);
    len.writeUInt32BE(head.length);
    return Buffer.concat([len, head, eml]);
}

const TO = ["-s", "a@example.com", "-r"];

test("send delivers a message byte for byte", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "m.eml"), LATIN1);

    const res = await sendeml(dir, server.port, ["send", ...TO, "b@example.com", "-f", "m.eml"]);

    assert.equal(res.code, 0, res.err);
    assert.deepEqual(server.messages, [LATIN1]);
});

test("hsenddir delivers a message byte for byte", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "in", "1_1_0_1_u_1_host"), queueFile(["b"], LATIN1));

    const res = await sendeml(dir, server.port, ["hsenddir", "-d", "in", "-m", "out"]);

    assert.equal(res.code, 0, res.err);
    assert.deepEqual(server.messages, [LATIN1]);
});

test("send exits 1 and says why when the server is down", async (t) => {
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "m.eml"), LATIN1);

    const args = ["send", ...TO, "b@example.com", "-f", "m.eml"];
    const res = await sendeml(dir, await closedPort(), args);

    assert.equal(res.code, 1);
    assert.match(res.err, /ECONNREFUSED/);
});

test("send exits 1 and says why when the recipient is refused", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "m.eml"), LATIN1);

    const res = await sendeml(dir, server.port, ["send", ...TO, "bad@example.com", "-f", "m.eml"]);

    assert.equal(res.code, 1);
    assert.match(res.err, /no such user/);
});

test("send exits 2 for a missing file and for a bad option", async (t) => {
    const dir = await tmp(t);
    assert.equal((await sendeml(dir, 1, ["send", "-f", "missing.eml", ...TO, "b@example.com"])).code, 2);
    assert.equal((await sendeml(dir, 1, ["send", ...TO, "b@example.com", "--nope"])).code, 2);
    assert.equal((await sendeml(dir, 1, ["senddir", "-d", "in", "-m", "out", ...TO, "b@example.com", "--max", "x"])).code, 2);
});

test("senddir exits 1 when a message is refused, and keeps it", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "in", "a.eml"), LATIN1);
    const args = ["senddir", "-d", "in", "-m", "out", ...TO];

    const refused = await sendeml(dir, server.port, [...args, "bad@example.com"]);
    assert.equal(refused.code, 1);
    assert.deepEqual(await fs.readdir(path.join(dir, "in")), ["a.eml"]);

    const sent = await sendeml(dir, server.port, [...args, "b@example.com"]);
    assert.equal(sent.code, 0, sent.err);
    assert.deepEqual(await fs.readdir(path.join(dir, "out")), ["a.eml"]);
});

test("an earlier message of the same name is kept", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "in", "a.eml"), LATIN1);
    await fs.writeFile(path.join(dir, "out", "a.eml"), "earlier");

    const res = await sendeml(dir, server.port, ["senddir", "-d", "in", "-m", "out", ...TO, "b@example.com"]);

    assert.equal(res.code, 0, res.err);
    assert.equal(await fs.readFile(path.join(dir, "out", "a.eml"), "utf8"), "earlier");
    assert.deepEqual(await fs.readFile(path.join(dir, "out", "a-1.eml")), LATIN1);
});

test("a message can be moved to another disk", async (t) => {
    const dir = await tmp(t);
    const src = path.join(dir, "in", "a.eml");
    const real = fs.rename;
    t.mock.method(fs, "rename", async (from: string, to: string) => {
        if (from === src) throw Object.assign(new Error("other disk"), { code: "EXDEV" });
        return real(from, to);
    });

    await fs.writeFile(src, LATIN1);
    assert.equal(await moveInto(src, path.join(dir, "out")), path.join(dir, "out", "a.eml"));
    assert.deepEqual(await fs.readFile(path.join(dir, "out", "a.eml")), LATIN1);
    assert.deepEqual(await fs.readdir(path.join(dir, "in")), []);

    await fs.writeFile(src, LATIN1);
    assert.equal(await moveInto(src, path.join(dir, "missing")), null);
    assert.deepEqual(await fs.readFile(src), LATIN1);
});

test("a wrong SMTP_PORT exits 2 before anything is sent", async (t) => {
    const dir = await tmp(t);
    for (const port of ["abc", "0", "70000"]) {
        const res = await sendeml(dir, port, ["ping"]);
        assert.equal(res.code, 2);
        assert.match(res.err, /SMTP_PORT is not a port number/);
    }
});

test("--debug works for every command that sends", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.mkdir(path.join(dir, "queue"));
    await fs.writeFile(path.join(dir, "m.eml"), LATIN1);
    await fs.writeFile(path.join(dir, "in", "a.eml"), LATIN1);
    await fs.writeFile(path.join(dir, "queue", "1_1_0_1_u_1_host"), queueFile(["b"], LATIN1));

    for (const args of [
        ["send", ...TO, "b@example.com", "-f", "m.eml"],
        ["senddir", ...TO, "b@example.com", "-d", "in", "-m", "out"],
        ["hsenddir", "-d", "queue", "-m", "out"],
    ]) {
        const res = await sendeml(dir, server.port, [...args, "--debug"]);
        assert.equal(res.code, 0, res.err);
        assert.match(res.out + res.err, /RCPT TO/, args[0]);
    }
});

test("hsenddir has no --moveto", async (t) => {
    const res = await sendeml(await tmp(t), 1, ["hsenddir", "-d", "in", "-m", "out", "--moveto", "x"]);
    assert.equal(res.code, 2);
    assert.match(res.err, /unknown option/);
});

test("a log directory that cannot be created does not stop anything", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "log"), "a file");
    await fs.writeFile(path.join(dir, "a.eml"), LATIN1);
    const res = await sendeml(dir, server.port, ["send", "-f", "a.eml", ...TO, "b@example.com"]);
    assert.equal(res.code, 0, res.err);
    assert.match(res.err, /^No logs are written: /);
    assert.equal(res.err.trim().split("\n").length, 1);
});

test("--max limits how many are sent, 0 included", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    for (const name of ["a.eml", "b.eml", "c.eml"]) {
        await fs.writeFile(path.join(dir, "in", name), LATIN1);
    }
    const args = ["senddir", "-d", "in", "-m", "out", ...TO, "b@example.com", "--max"];

    await sendeml(dir, server.port, [...args, "0"]);
    assert.equal(server.delivered(), 0);
    await sendeml(dir, server.port, [...args, "2"]);
    assert.equal(server.delivered(), 2);
});

test("hsenddir names the recipients the server refused", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "in", "1_1_0_1_u_1_host"), queueFile(["b", "bad"], LATIN1));

    const res = await sendeml(dir, server.port, ["hsenddir", "-d", "in", "-m", "out"]);

    assert.equal(res.code, 1);
    assert.match(res.err, /Refused for: bad@example.com/);
    assert.equal(server.delivered(), 1);
    assert.equal((await fs.readdir(path.join(dir, "out"))).length, 1);
});

test("hsenddir skips a file it cannot read and sends the rest", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "in", "0_junk"), "xx");
    await fs.writeFile(path.join(dir, "in", "1_1_0_1_u_1_host"), queueFile(["b"], LATIN1));

    const res = await sendeml(dir, server.port, ["hsenddir", "-d", "in", "-m", "out"]);

    assert.equal(res.code, 1);
    assert.equal(server.delivered(), 1);
    assert.deepEqual(await fs.readdir(path.join(dir, "in")), ["0_junk"]);
});

test("ping sends the given subject and text, and --debug shows the conversation", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    const args = ["ping", ...TO, "b@example.com", "--subject", "My subject", "--text", "My text"];

    const quiet = await sendeml(dir, server.port, args);
    assert.equal(quiet.code, 0, quiet.err);
    assert.match(server.messages[0].toString(), /Subject: My subject\r\n\r\nMy text/);
    assert.doesNotMatch(quiet.out + quiet.err, /RCPT TO/);

    const loud = await sendeml(dir, server.port, [...args, "--debug"]);
    assert.match(loud.out + loud.err, /RCPT TO/);
});

test("ping exits 1 without a stack trace when the server is down", async (t) => {
    const res = await sendeml(await tmp(t), await closedPort(), ["ping"]);
    assert.equal(res.code, 1);
    assert.match(res.err, /ECONNREFUSED/);
    assert.doesNotMatch(res.err, / at /);
});

test("ping exits 1 when the recipient is refused", async (t) => {
    const server = await smtpServer(t);
    const res = await sendeml(await tmp(t), server.port, ["ping", ...TO, "bad@example.com"]);
    assert.equal(res.code, 1);
    assert.match(res.err, /no such user/);
});

test("ls reports a missing directory", async (t) => {
    const res = await sendeml(await tmp(t), 1, ["ls", "-d", "missing"]);
    assert.equal(res.code, 2);
    assert.match(res.err, /Directory does not exist: missing/);
});

test("--version matches package.json", async (t) => {
    const manifest = await fs.readFile(path.join(import.meta.dirname, "../package.json"), "utf8");
    const res = await sendeml(await tmp(t), 1, ["--version"]);
    assert.equal(res.code, 0);
    assert.equal(res.out.trim(), JSON.parse(manifest).version);
});
