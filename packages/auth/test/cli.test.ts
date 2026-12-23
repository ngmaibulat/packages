import assert from "node:assert/strict";
import { createServer, type AddressInfo } from "node:net";
import { test } from "node:test";

import { runBin } from "./helpers.ts";

/** A local port that was just free, so connecting to it is refused. */
async function closedPort(): Promise<string> {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    await new Promise((resolve) => server.close(resolve));
    return String(port);
}

async function unreachable(): Promise<Record<string, string>> {
    return {
        AUTH_DB_HOST: "127.0.0.1",
        AUTH_DB_PORT: await closedPort(),
        AUTH_DB_USER: "admin",
        AUTH_DB_PASS: "s3cret-db-pass",
        AUTH_DB_NAME: "userdb",
    };
}

// This is the test that notices a broken knex import: `help` never loads a
// connection, and typecheck and the bundler both accept `import { knex }`.
test("ping against a closed port exits 2 and names the cause", async () => {
    const res = await runBin("auth", ["ping"], await unreachable());

    assert.equal(res.timedOut, false);
    assert.equal(res.code, 2, res.stderr);
    assert.match(res.stderr, /ECONNREFUSED/);
    // knex would add its own stack trace on stdout.
    assert.doesNotMatch(res.stdout, /ECONNREFUSED/);
});

test("check against an unreachable database does not exit 0", async () => {
    const res = await runBin("auth", ["check", "bob", "pw"], await unreachable());

    assert.equal(res.timedOut, false);
    assert.equal(res.code, 2);
    assert.match(res.stderr, /ECONNREFUSED/);
});

test("help needs no settings", async () => {
    const res = await runBin("auth", ["help"]);

    assert.equal(res.code, 0, res.stderr);
    assert.match(res.stdout, /delete <email>/);
});

test("list without settings exits 2", async () => {
    const res = await runBin("auth", ["list"]);

    assert.equal(res.code, 2);
    assert.match(res.stderr, /AUTH_DB_HOST/);
});

test("an unknown command and no command exit 2", async () => {
    const unknown = await runBin("auth", ["frobnicate"]);
    assert.equal(unknown.code, 2);
    assert.match(unknown.stderr, /frobnicate/);

    const none = await runBin("auth", []);
    assert.equal(none.code, 2);
});

test("an unsupported driver or a bad port exits 2", async () => {
    const env = await unreachable();

    const driver = await runBin("auth", ["ping"], { ...env, AUTH_DB_DRIVER: "pg" });
    assert.equal(driver.code, 2);
    assert.match(driver.stderr, /AUTH_DB_DRIVER.*pg/);

    const port = await runBin("auth", ["ping"], { ...env, AUTH_DB_PORT: "abc" });
    assert.equal(port.code, 2);
    assert.match(port.stderr, /AUTH_DB_PORT/);
});

test("unusable TLS settings exit 2 before connecting", async () => {
    const env = await unreachable();
    const settings: Record<string, string>[] = [
        { AUTH_DB_TLS: "on" },
        { AUTH_DB_TLS_CA: "ca.pem" },
        { AUTH_DB_TLS: "verify-ca" },
        { AUTH_DB_TLS: "verify" }, // the host is an IP address
        { AUTH_DB_TLS: "verify", AUTH_DB_HOST: "localhost", AUTH_DB_TLS_CA: "missing.pem" },
    ];

    for (const setting of settings) {
        const res = await runBin("auth", ["ping"], { ...env, ...setting });
        assert.equal(res.code, 2, JSON.stringify(setting));
        assert.match(res.stderr, /AUTH_DB_TLS/);
        assert.doesNotMatch(res.stderr, /ECONNREFUSED/);
    }
});

test("info hides the database password", async () => {
    const res = await runBin("auth", ["info"], await unreachable());

    assert.equal(res.code, 0, res.stderr);
    assert.match(res.stdout, /\*{8}/);
    assert.doesNotMatch(res.stdout + res.stderr, /s3cret-db-pass/);
});

test("bcrypt output is accepted by bcrypt-compare", async () => {
    const hashed = await runBin("bcrypt", ["P@ssw0rd"]);
    assert.equal(hashed.code, 0, hashed.stderr);
    const hash = hashed.stdout.trim();
    assert.match(hash, /^\$2[aby]\$10\$/);

    assert.equal((await runBin("bcrypt-compare", ["P@ssw0rd", hash])).code, 0);
    assert.equal((await runBin("bcrypt-compare", ["wrong", hash])).code, 1);
});

test("bcrypt and bcrypt-compare exit 2 when they cannot run", async () => {
    assert.equal((await runBin("bcrypt", [])).code, 2);
    assert.equal((await runBin("bcrypt-compare", ["only-one"])).code, 2);

    const long = await runBin("bcrypt", ["x".repeat(73)]);
    assert.equal(long.code, 2);
    assert.equal(long.stdout, "");
    assert.match(long.stderr, /72 bytes/);
});
