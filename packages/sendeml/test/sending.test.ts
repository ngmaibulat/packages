import assert from "node:assert";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import { authServer, closedPort, REMOTE, sendeml, smtpServer } from "./helpers.ts";

const LATIN1 = Buffer.concat([
    Buffer.from("Subject: t\r\n\r\ncaf"),
    Buffer.from([0xe9, 0x0d, 0x0a, 0x80, 0xff, 0x0d, 0x0a]),
]);

async function tmp(t: TestContext) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sendeml-send-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    for (const sub of ["in", "out", "failed"]) await fs.mkdir(path.join(dir, sub));
    return dir;
}

const ls = async (dir: string, sub: string) => (await fs.readdir(path.join(dir, sub))).sort();

/** A Haraka queue file per recipient list, named in the order they are sent. */
async function queue(dir: string, rcpts: string[][], text: (i: number) => string = (i) => `n${i}`, from = "from") {
    for (const [i, users] of rcpts.entries()) {
        const head = Buffer.from(
            JSON.stringify({
                queue_time: 1700000000000,
                rcpt_to: users.map((user) => ({ user, host: "example.com" })),
                mail_from: { user: from, host: "example.com" },
            })
        );
        const len = Buffer.alloc(4);
        len.writeUInt32BE(head.length);
        const eml = Buffer.from(`Subject: t\r\n\r\n${text(i)}\r\n`);
        await fs.writeFile(path.join(dir, "in", String(i).padStart(3, "0")), Buffer.concat([len, head, eml]));
    }
}

const HSEND = ["hsenddir", "-d", "in", "-m", "out"];

test("send -f - reads bytes from standard input", async (t) => {
    const server = await smtpServer(t);
    const res = await sendeml(await tmp(t), server.port, ["send", "-f", "-", "-s", "sender@example.com", "-r", "recipient@example.com"], {}, LATIN1);
    assert.equal(res.code, 0, res.err);
    assert.deepEqual(server.messages, [LATIN1]);
});

test("send -f - exits 2 for empty input", async (t) => {
    const res = await sendeml(await tmp(t), 1, ["send", "-f", "-", "-s", "sender@example.com", "-r", "recipient@example.com"]);
    assert.equal(res.code, 2);
    assert.match(res.err, /standard input/i);
});

test("several recipients, one refused", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    const eml = path.join(dir, "in", "a.eml");
    const to = ["-s", "a@example.com", "-r", "b@example.com", "--rcpt", "bad@example.com", "-r", "c@example.com"];

    for (const args of [
        ["ping", ...to],
        ["send", "-f", "in/a.eml", ...to],
        ["senddir", "-d", "in", "-m", "out", ...to],
    ]) {
        await fs.writeFile(eml, LATIN1);
        server.commands.length = 0;
        const before = server.delivered();
        const res = await sendeml(dir, server.port, args);

        assert.equal(res.code, 1, args[0]);
        assert.match(res.err, /Refused for: bad@example.com/, args[0]);
        assert.equal(server.delivered(), before + 1, args[0]);
        assert.deepEqual(
            server.commands.filter((c) => /^RCPT/.test(c)),
            ["b", "bad", "c"].map((user) => `RCPT TO:<${user}@example.com>`)
        );
    }
    assert.deepEqual(await ls(dir, "out"), ["a.eml"]);
});

test("ping without -r uses the default recipient", async (t) => {
    const server = await smtpServer(t);
    await sendeml(await tmp(t), server.port, ["ping"]);
    assert.deepEqual(server.commands.filter((c) => /^RCPT/.test(c)), ["RCPT TO:<recipient@example.com>"]);
});

test("one connection carries every message, in order", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await queue(dir, Array(5).fill(["ann"]));

    const res = await sendeml(dir, server.port, HSEND);

    assert.equal(res.code, 0, res.err);
    assert.equal(server.connections(), 1);
    assert.deepEqual(server.messages.map((m) => m.toString().match(/n\d/)?.[0]), ["n0", "n1", "n2", "n3", "n4"]);
    assert.match(res.out, /5 sent, 0 temporary, 0 permanent/);
});

test("a server that hangs up between messages gets each of them once", async (t) => {
    const server = await smtpServer(t, { perConnection: 1 });
    const dir = await tmp(t);
    await queue(dir, Array(3).fill(["ann"]));

    const res = await sendeml(dir, server.port, HSEND);

    assert.equal(res.code, 0, res.err);
    assert.deepEqual(server.messages.map((m) => m.toString().match(/n\d/)?.[0]), ["n0", "n1", "n2"]);
    assert.deepEqual(await ls(dir, "in"), []);
});

test("an unusable server stops the run and moves nothing", async (t) => {
    const dir = await tmp(t);
    await queue(dir, Array(100).fill(["ann"]));

    const res = await sendeml(dir, await closedPort(), [...HSEND, "--failDest", "failed"]);

    assert.equal(res.code, 1);
    assert.equal(res.err.match(/ECONNREFUSED/g)?.length, 1);
    assert.match(res.out, /0 sent, 0 temporary, 0 permanent, 100 not tried/);
    assert.equal((await ls(dir, "in")).length, 100);
    assert.deepEqual(await ls(dir, "failed"), []);
});

test("a missing STARTTLS or a refused login stops the run", async (t) => {
    const dir = await tmp(t);
    await queue(dir, [["ann"], ["bob"]]);
    const login = { SMTP_HOST: REMOTE, SMTP_USER: "me", SMTP_PASS: "secret" };

    const noTls = await authServer(t, { disabledCommands: ["STARTTLS"] });
    const noLogin = await authServer(t, {
        onAuth: (_auth, _session, callback) => callback(new Error("no")),
        disabledCommands: ["STARTTLS"],
    });

    for (const [port, env] of [
        [noTls.port, login],
        [noLogin.port, { ...login, SMTP_TLS: "opportunistic" }],
    ] as const) {
        const res = await sendeml(dir, port, [...HSEND, "--failDest", "failed"], env);
        assert.equal(res.code, 1);
        assert.match(res.out, /0 sent, 0 temporary, 0 permanent, 2 not tried/);
    }
    assert.equal((await ls(dir, "in")).length, 2);
    assert.deepEqual(await ls(dir, "failed"), []);
});

test("a server that wants a login is not a refusal of the message", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await queue(dir, [["ann"], ["bob"]], undefined, "auth");
    const res = await sendeml(dir, server.port, [...HSEND, "--failDest", "failed"]);
    assert.equal(res.code, 1);
    assert.match(res.out, /2 not tried/);
    assert.equal((await ls(dir, "in")).length, 2);
});

test("a connection lost during one message does not stop the others", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await queue(dir, [["ann"], ["drop"], ["cat"]]);

    const res = await sendeml(dir, server.port, [...HSEND, "--failDest", "failed"]);

    assert.equal(res.code, 1);
    assert.match(res.out, /2 sent, 1 temporary, 0 permanent/);
    assert.equal(server.commands.filter((c) => c === "RCPT TO:<drop@example.com>").length, 1);
    assert.deepEqual(await ls(dir, "in"), ["001"]);
});

test("--failDest receives only what was refused for good", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await queue(dir, [["ann"], ["bad"], ["tmp"], ["bad", "tmp"], ["bob"]], (i) => (i === 4 ? "spam" : `n${i}`));
    await fs.writeFile(path.join(dir, "failed", "001"), "earlier");

    const res = await sendeml(dir, server.port, [...HSEND, "--failDest", "failed"]);

    assert.equal(res.code, 1);
    assert.match(res.out, /1 sent, 2 temporary, 2 permanent/);
    assert.deepEqual(await ls(dir, "in"), ["002", "003"]);
    assert.deepEqual(await ls(dir, "out"), ["000"]);
    assert.deepEqual(await ls(dir, "failed"), ["001", "001-1", "004"]);
    assert.equal(await fs.readFile(path.join(dir, "failed", "001"), "utf8"), "earlier");
});

test("a message refused for good stays without --failDest", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await queue(dir, [["bad"]]);
    const res = await sendeml(dir, server.port, HSEND);
    assert.match(res.err, /permanent/);
    assert.deepEqual(await ls(dir, "in"), ["000"]);
});

test("--failDest must exist, and be neither of the other two", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await queue(dir, [["ann"]]);
    for (const failDest of ["missing", "in", "out/../in", "out"]) {
        const res = await sendeml(dir, server.port, [...HSEND, "--failDest", failDest]);
        assert.equal(res.code, 2, failDest);
    }
    assert.equal(server.connections(), 0);
});
