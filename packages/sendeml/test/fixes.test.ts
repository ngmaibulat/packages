import assert from "node:assert";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import { loadSettings } from "../src/settings.ts";
import { getSmtpOptions } from "../src/smtp.ts";
import { authServer, certFile, REMOTE, sendeml, smtpServer } from "./helpers.ts";

const EML = Buffer.from("Subject: t\r\n\r\nhi\r\n");
const NAME = "1_1_0_1_u_1_host";

async function tmp(t: TestContext) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sendeml-fix-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    await fs.mkdir(path.join(dir, "in"));
    await fs.mkdir(path.join(dir, "out"));
    await fs.writeFile(path.join(dir, "m.eml"), EML);
    return dir;
}

type Addr = { user: string | null; host: string | null };

function queueFile(from: Addr, to: Addr[]): Buffer {
    const head = Buffer.from(JSON.stringify({ queue_time: 1700000000000, rcpt_to: to, mail_from: from }));
    const len = Buffer.alloc(4);
    len.writeUInt32BE(head.length);
    return Buffer.concat([len, head, EML]);
}

const ann = { user: "ann", host: "example.com" };
const HSEND = ["hsenddir", "-d", "in", "-m", "out"];
const SEND = ["send", "-f", "m.eml", "-s", "a@example.com", "-r", "b@example.com"];
const LOGIN = { SMTP_HOST: REMOTE, SMTP_USER: "me", SMTP_PASS: "secret" };
const TRUST = { NODE_EXTRA_CA_CERTS: certFile };

test("hsenddir leaves a file Haraka is still writing", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "in", NAME), queueFile(ann, [ann]));
    await fs.writeFile(path.join(dir, "in", `__tmp__.${NAME}`), queueFile(ann, [ann]));

    const res = await sendeml(dir, server.port, HSEND);

    assert.equal(res.code, 0, res.err);
    assert.equal(server.delivered(), 1);
    assert.deepEqual(await fs.readdir(path.join(dir, "in")), [`__tmp__.${NAME}`]);
});

test("senddir sends a file whatever its name", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "in", "__tmp__.eml"), EML);
    const res = await sendeml(dir, server.port, ["senddir", "-d", "in", "-m", "out", "-s", "sender@example.com", "-r", "recipient@example.com"]);
    assert.equal(res.code, 0, res.err);
    assert.equal(server.delivered(), 1);
});

test("hsenddir delivers a bounce, which has an empty sender", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "in", NAME), queueFile({ user: "", host: "" }, [ann]));
    await fs.writeFile(path.join(dir, "in", `${NAME}2`), queueFile({ user: null, host: null }, [ann]));

    const res = await sendeml(dir, server.port, HSEND);

    assert.equal(res.code, 0, res.err);
    assert.deepEqual(server.commands.filter((c) => /^MAIL/.test(c)), ["MAIL FROM:<>", "MAIL FROM:<>"]);
    assert.deepEqual(await fs.readdir(path.join(dir, "in")), []);
});

test("hsenddir sends to a user without a host, and refuses an empty recipient", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    const none = { user: "", host: "" };
    await fs.writeFile(path.join(dir, "in", `1${NAME}`), queueFile(ann, [{ user: "postmaster", host: "" }]));
    await fs.writeFile(path.join(dir, "in", `2${NAME}`), queueFile(ann, [ann, none]));

    const res = await sendeml(dir, server.port, HSEND);

    assert.equal(res.code, 1);
    assert.match(res.err, /empty recipient/i);
    assert.deepEqual(server.commands.filter((c) => /^RCPT/.test(c)), ["RCPT TO:<postmaster>"]);
    assert.deepEqual(await fs.readdir(path.join(dir, "in")), [`2${NAME}`]);
});

test("SMTP_TLS and its defaults", () => {
    const saved = { ...process.env };
    const cases: [Record<string, string>, boolean, boolean][] = [
        // settings, secure, requireTLS
        [{ SMTP_TLS: "implicit" }, true, false],
        [{ SMTP_TLS: "starttls" }, false, true],
        [{ SMTP_TLS: "opportunistic", SMTP_PORT: "465" }, false, false],
        [{ SMTP_TLS: "opportunistic", SMTP_USER: "me", SMTP_HOST: "mx.example.com" }, false, false],
        [{ SMTP_PORT: "465" }, true, false],
        [{ SMTP_PORT: "465", SMTP_USER: "me", SMTP_HOST: "mx.example.com" }, true, false],
        [{ SMTP_USER: "me", SMTP_HOST: "mx.example.com" }, false, true],
        [{ SMTP_USER: "me", SMTP_HOST: "localhost" }, false, false],
        [{ SMTP_USER: "me", SMTP_HOST: "127.0.0.1" }, false, false],
        [{ SMTP_USER: "me", SMTP_HOST: "::1" }, false, false],
        [{ SMTP_USER: "me" }, false, false],
        [{ SMTP_HOST: "mx.example.com" }, false, false],
    ];

    try {
        for (const [settings, secure, requireTLS] of cases) {
            for (const name of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_TLS"]) {
                delete process.env[name];
            }
            Object.assign(process.env, settings);
            const options = getSmtpOptions(loadSettings());
            const label = JSON.stringify(settings);
            assert.equal(options.secure, secure, label);
            assert.equal(options.requireTLS ?? false, requireTLS, label);
        }
    } finally {
        process.env = saved;
    }
});

test("an unknown SMTP_TLS exits 2", async (t) => {
    const res = await sendeml(await tmp(t), 1, ["ping"], { SMTP_TLS: "yes" });
    assert.equal(res.code, 2);
    assert.match(res.err, /SMTP_TLS/);
});

test("a password is not sent when the server offers no STARTTLS", async (t) => {
    const server = await authServer(t, { disabledCommands: ["STARTTLS"] });
    const dir = await tmp(t);

    const res = await sendeml(dir, server.port, SEND, LOGIN);

    assert.equal(res.code, 1);
    assert.deepEqual(server.logins, []);
    assert.doesNotMatch(server.commands.join("\n"), /"C:" "AUTH/);
    assert.match(res.err, /SMTP_TLS/);
});

test("ping names SMTP_TLS too when STARTTLS is missing", async (t) => {
    const server = await authServer(t, { disabledCommands: ["STARTTLS"] });
    const res = await sendeml(await tmp(t), server.port, ["ping"], LOGIN);
    assert.equal(res.code, 1);
    assert.match(res.err, /SMTP_TLS/);
    assert.deepEqual(server.logins, []);
});

test("SMTP_TLS=opportunistic logs in without encryption, as before", async (t) => {
    const server = await authServer(t, { disabledCommands: ["STARTTLS"] });
    const res = await sendeml(await tmp(t), server.port, SEND, { ...LOGIN, SMTP_TLS: "opportunistic" });
    assert.equal(res.code, 0, res.err);
    assert.deepEqual(server.logins, ["me:secret"]);
});

for (const mode of ["implicit", "starttls"]) {
    test(`${mode} delivers over TLS, and only to a trusted certificate`, async (t) => {
        const server = await authServer(t, { secure: mode === "implicit" });
        const dir = await tmp(t);
        const env = { ...LOGIN, SMTP_TLS: mode };

        const untrusted = await sendeml(dir, server.port, SEND, env);
        assert.equal(untrusted.code, 1);
        assert.match(untrusted.err, /certificate/i);
        assert.deepEqual(server.logins, []);

        const sent = await sendeml(dir, server.port, SEND, { ...env, ...TRUST });
        assert.equal(sent.code, 0, sent.err);
        assert.deepEqual(server.logins, ["me:secret"]);
        assert.deepEqual(server.messages, [EML]);
    });
}

test(".env alone sets where and what is logged", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    const unset = { LOG_DIR: undefined, LOG_LEVEL: undefined, LOG_CLI: undefined };

    await fs.writeFile(path.join(dir, ".env"), 'LOG_DIR="./elsewhere"\nLOG_LEVEL="error"\n');
    const quiet = await sendeml(dir, server.port, SEND, unset);
    assert.equal(quiet.code, 0, quiet.err);
    assert.equal(await fs.readFile(path.join(dir, "elsewhere", "all.log"), "utf8"), "");
    await assert.rejects(fs.stat(path.join(dir, "log")));

    await fs.writeFile(path.join(dir, ".env"), 'LOG_DIR="./elsewhere"\nLOG_CLI="1"\n');
    const loud = await sendeml(dir, server.port, SEND, unset);
    assert.match(loud.out, /accepted/);
    assert.match(await fs.readFile(path.join(dir, "elsewhere", "all.log"), "utf8"), /accepted/);
});
