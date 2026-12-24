import assert from "node:assert";
import { generateKeyPairSync } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import { dkimVerify } from "mailauth/lib/dkim/verify";

import { isSignedBy, splitHeader } from "../src/message.ts";
import { authServer, certFile, REMOTE, sendeml, smtpServer } from "./helpers.ts";

const EML = Buffer.from("From: a@example.com\r\nSubject: t\r\n\r\nhi\r\n");
const SEND = ["send", "-f", "m.eml", "-s", "sender@example.com", "-r", "recipient@example.com"];

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "der" },
});

/** The temp dir is the home directory too. */
async function tmp(t: TestContext, profiles?: unknown) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sendeml-prof-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    await fs.writeFile(path.join(dir, "m.eml"), EML);
    await fs.writeFile(path.join(dir, "key.pem"), privateKey);
    if (profiles !== undefined) {
        const text = typeof profiles === "string" ? profiles : JSON.stringify({ profiles });
        await fs.writeFile(path.join(dir, ".sendeml.json"), text, { mode: 0o600 });
    }
    return dir;
}

/** The results of every signature, with the public key instead of DNS. */
async function verify(eml: Buffer) {
    const { results } = await dkimVerify(eml, {
        resolver: async (name: string) => {
            assert.equal(name, "sel._domainkey.example.com");
            return [[`v=DKIM1; k=rsa; p=${publicKey.toString("base64")}`]];
        },
    });
    return results.map((item: any) => item.status.result);
}

const DKIM = { NODE_EXTRA_CA_CERTS: certFile, DKIM_DOMAIN: "example.com", DKIM_SELECTOR: "sel", DKIM_KEY: "key.pem" };

test("a profile replaces every setting of the environment", async (t) => {
    const chosen = await authServer(t);
    const other = await authServer(t);
    const dir = await tmp(t, {
        plain: { host: "127.0.0.1", port: chosen.port },
        login: { host: REMOTE, port: chosen.port, tls: "starttls", user: "me", pass: "secret" },
    });
    const env = {
        ...DKIM,
        HOME: dir,
        SMTP_USER: "env",
        SMTP_PASS: "env-secret",
        SMTP_TLS: "implicit",
        NODE_EXTRA_CA_CERTS: certFile,
    };

    const plain = await sendeml(dir, other.port, [...SEND, "--profile", "plain"], env);
    assert.equal(plain.code, 0, plain.err);
    assert.deepEqual(chosen.logins, []);
    assert.deepEqual(chosen.messages, [EML], "not signed either");

    const login = await sendeml(dir, other.port, [...SEND, "--profile", "login"], env);
    assert.equal(login.code, 0, login.err);
    assert.deepEqual(chosen.logins, ["me:secret"]);
    assert.deepEqual(other.messages, []);
});

test("a profile gets the same safe default for encryption", async (t) => {
    const server = await authServer(t, { disabledCommands: ["STARTTLS"] });
    const dir = await tmp(t, { p: { host: REMOTE, port: server.port, user: "me", pass: "secret" } });
    const res = await sendeml(dir, 1, [...SEND, "--profile", "p"], { HOME: dir });
    assert.equal(res.code, 1);
    assert.deepEqual(server.logins, []);
});

test("without --profile the file is not read", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, "not json");
    const res = await sendeml(dir, server.port, SEND, { HOME: dir });
    assert.equal(res.code, 0, res.err);
    assert.equal(res.err, "");
});

test("a mistake in the profiles exits 2 and shows no password", async (t) => {
    const pass = "hunter2";
    const cases: [string, unknown, RegExp][] = [
        ["missing file", undefined, /Cannot read the profiles/],
        ["invalid JSON", `{"profiles": {"p": {"pass": "${pass}" oops}}}`, /Not valid JSON/],
        ["unknown profile", { ses: { host: "h", pass }, lab: { host: "h" } }, /No profile "p".*Profiles: ses, lab/],
        ["not a profile", { p: pass }, /not an object/],
        ["unknown key", { p: { host: "h", pass, sercure: true } }, /unknown key: sercure/],
        ["wrong type", { p: { host: "h", pass: [pass] } }, /pass must be of type string/],
        ["port as text", { p: { host: "h", port: "25", pass } }, /port must be of type number/],
        ["bad port", { p: { host: "h", port: 0, pass } }, /port is not a port number/],
        ["bad tls", { p: { host: "h", tls: "yes", pass } }, /tls must be one of/],
        ["no host", { p: { port: 25, pass } }, /has no host/],
        ["unknown dkim key", { p: { host: "h", dkim: { domian: "x" } } }, /dkim has an unknown key: domian/],
        ["half of dkim", { p: { host: "h", dkim: { domain: "x" } } }, /all three or none/],
        ["unknown key outside", '{"profile": {}}', /unknown key: profile/],
    ];

    await Promise.all(cases.map(async ([name, profiles, message]) => {
        const dir = await tmp(t, profiles);
        const res = await sendeml(dir, 1, [...SEND, "--profile", "p"], { HOME: dir });
        assert.equal(res.code, 2, name);
        assert.match(res.err, message, name);
        assert.doesNotMatch(res.out + res.err, new RegExp(pass), name);
    }));

    const dir = await tmp(t, { p: { host: "h" } });
    const res = await sendeml(dir, 1, [...SEND, "--profile", "constructor"], { HOME: dir });
    assert.equal(res.code, 2);
});

test("a file others can read gets a warning", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, { p: { host: "127.0.0.1", port: server.port } });
    const args = [...SEND, "--profile", "p"];

    assert.doesNotMatch((await sendeml(dir, 1, args, { HOME: dir })).err, /chmod/);
    await fs.chmod(path.join(dir, ".sendeml.json"), 0o644);
    const res = await sendeml(dir, 1, args, { HOME: dir });
    assert.equal(res.code, 0, res.err);
    assert.match(res.err, /chmod 600/);
});

test("a signature verifies on the message as received", async (t) => {
    const server = await authServer(t);
    const dir = await tmp(t);
    const head = "From: a@example.com\r\nTo: b@example.com\r\nSubject: folded\r\n  subject\r\n\r\n";
    const bodies = {
        plain: Buffer.from(`${head}hi\r\n`),
        "8-bit": Buffer.concat([Buffer.from(`${head}caf`), Buffer.from([0xe9, 0x0d, 0x0a, 0x80, 0xff, 0x0d, 0x0a])]),
        "bare LF": Buffer.from(`${head}one  two\nthree\n\n\n`.replaceAll("\r\n", "\n")),
        "leading dots": Buffer.from(`${head}.one\r\n..two\r\n.\r\nthree\r\n`),
        "no final line ending": Buffer.from(`${head}hi`),
    };

    for (const [name, eml] of Object.entries(bodies)) {
        await fs.writeFile(path.join(dir, "m.eml"), eml);
        const res = await sendeml(dir, server.port, SEND, DKIM);
        assert.equal(res.code, 0, res.err);
        assert.deepEqual(await verify(server.messages.at(-1)!), ["pass"], name);
    }

    const changed = Buffer.from(server.messages[0].toString().replace("hi", "ho"));
    assert.notDeepEqual(await verify(changed), ["pass"], "the check itself can fail");
});

test("a message is signed once for a domain, and beside another domain's signature", async (t) => {
    const server = await authServer(t);
    const dir = await tmp(t);

    await sendeml(dir, server.port, SEND, DKIM);
    const signed = server.messages[0];
    await fs.writeFile(path.join(dir, "m.eml"), signed);
    await sendeml(dir, server.port, SEND, { ...DKIM, DKIM_DOMAIN: "EXAMPLE.com" });
    assert.deepEqual(server.messages[1], signed);

    await sendeml(dir, server.port, SEND, { ...DKIM, DKIM_DOMAIN: "example.org" });
    const names = splitHeader(server.messages[2]).fields.map((field) => field.name);
    assert.equal(names.filter((name) => name === "dkim-signature").length, 2);
});

test("ping and senddir sign too, and so does a profile, with a key beside its file", async (t) => {
    const server = await authServer(t);
    const dir = await tmp(t, {
        p: {
            host: "127.0.0.1",
            port: server.port,
            dkim: { domain: "example.com", selector: "sel", key: "key.pem" },
        },
    });
    const elsewhere = await tmp(t);
    await fs.rm(path.join(elsewhere, "key.pem"));
    await fs.mkdir(path.join(elsewhere, "in"));
    await fs.mkdir(path.join(elsewhere, "out"));
    await fs.writeFile(path.join(elsewhere, "in", "a.eml"), EML);

    for (const args of [["ping"], ["senddir", "-d", "in", "-m", "out", "-s", "sender@example.com", "-r", "recipient@example.com"]]) {
        const res = await sendeml(elsewhere, 1, [...args, "--profile", "p"], { HOME: dir, NODE_EXTRA_CA_CERTS: certFile });
        assert.equal(res.code, 0, res.err);
        assert.deepEqual(await verify(server.messages.at(-1)!), ["pass"]);
    }
});

test("incomplete or unreadable DKIM settings exit 2 before connecting", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "bad.pem"), "not a key");

    for (const env of [
        { DKIM_DOMAIN: "example.com" },
        { ...DKIM, DKIM_SELECTOR: "" },
        { ...DKIM, DKIM_KEY: "missing.pem" },
        { ...DKIM, DKIM_KEY: "bad.pem" },
        { ...DKIM, DKIM_KEY: privateKey },
    ]) {
        const res = await sendeml(dir, server.port, SEND, env);
        assert.equal(res.code, 2);
        assert.match(res.err, /DKIM_/);
        assert.doesNotMatch(res.err, /BEGIN/);
    }
    assert.equal(server.connections(), 0);
});

test("a signature is found when folded, and not in the body", () => {
    const folded = "DKIM-Signature: v=1; a=rsa-sha256;\r\n\td=Example.com;\r\n s=x\r\n\r\n";
    assert.equal(isSignedBy(Buffer.from(folded), "example.com"), true);
    assert.equal(isSignedBy(Buffer.from(folded), "le.com"), false);
    assert.equal(isSignedBy(Buffer.from(`Subject: t\n\n${folded}`), "example.com"), false);
});
