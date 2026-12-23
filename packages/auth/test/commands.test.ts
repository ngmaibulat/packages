import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import bcrypt from "bcryptjs";

import type { DbConfig } from "../src/db.ts";
import { add, checkpw, chpw, del, info, init, list, ping } from "../src/dbutils.ts";
import type { ExitCode } from "../src/dbutils.ts";
import { describeError } from "../src/errors.ts";
import type { UserStore } from "../src/store.ts";

/** An in-memory UserStore that records which methods were called. */
function memoryStore(users: Record<string, string> = {}, schema = true) {
    const rows = new Map(Object.entries(users));
    const calls: string[] = [];

    const store: UserStore = {
        async ping() {
            calls.push("ping");
        },
        async hasSchema() {
            calls.push("hasSchema");
            return schema;
        },
        async createSchema() {
            calls.push("createSchema");
            schema = true;
        },
        async list() {
            calls.push("list");
            return [...rows.keys()].map((email) => ({ email }));
        },
        async find(email) {
            calls.push("find");
            const hash = rows.get(email);
            return hash === undefined ? undefined : { email, hash };
        },
        async create(email, hash) {
            calls.push("create");
            if (rows.has(email)) {
                throw Object.assign(new Error(`insert ${hash}`), {
                    code: "ER_DUP_ENTRY",
                    sqlMessage: `Duplicate entry '${email}'`,
                });
            }
            rows.set(email, hash);
        },
        async setHash(email, hash) {
            calls.push("setHash");
            if (!rows.has(email)) return false;
            rows.set(email, hash);
            return true;
        },
        async remove(email) {
            calls.push("remove");
            return rows.delete(email);
        },
        async close() {},
    };

    return { store, rows, calls };
}

/** Capture what a command prints. */
function capture(t: TestContext) {
    const lines: string[] = [];
    const record = (...args: unknown[]) => {
        lines.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
    };
    t.mock.method(console, "log", record);
    t.mock.method(console, "error", record);
    return () => lines.join("\n");
}

const hashOf = (pass: string) => bcrypt.hashSync(pass, 4);

const guarded: [string, (store: UserStore) => Promise<ExitCode>][] = [
    ["list", (s) => list(s)],
    ["add", (s) => add(s, "new", "pw")],
    ["chpass", (s) => chpw(s, "bob", "pw")],
    ["delete", (s) => del(s, "bob")],
    ["check", (s) => checkpw(s, "bob", "right")],
];

for (const [name, run] of guarded) {
    test(`${name} stops when the database is unreachable`, async (t) => {
        const output = capture(t);
        const { store, calls } = memoryStore({ bob: hashOf("right") });
        store.ping = async () => {
            throw new Error("no route");
        };

        assert.equal(await run(store), 2);
        assert.deepEqual(calls, []);
        assert.match(output(), /no route/);
    });

    test(`${name} stops when there is no schema`, async (t) => {
        const output = capture(t);
        const { store, calls } = memoryStore({ bob: hashOf("right") }, false);

        assert.equal(await run(store), 2);
        assert.deepEqual(calls, ["ping", "hasSchema"]);
        assert.match(output(), /auth init/);
    });
}

test("missing arguments are a usage error and touch nothing", async (t) => {
    const output = capture(t);
    const { store, calls } = memoryStore();

    assert.equal(await add(store), 2);
    assert.equal(await add(store, "bob"), 2);
    assert.equal(await chpw(store, "bob"), 2);
    assert.equal(await checkpw(store, "bob"), 2);
    assert.deepEqual(calls, []);
    assert.doesNotMatch(output(), /delete/);

    assert.equal(await del(store), 2);
    assert.match(output(), /Usage: auth delete <email>/);
});

test("check: right, wrong and unknown", async (t) => {
    capture(t);
    const { store } = memoryStore({ bob: hashOf("right") });

    assert.equal(await checkpw(store, "bob", "right"), 0);
    assert.equal(await checkpw(store, "bob", "wrong"), 1);
    assert.equal(await checkpw(store, "eve", "right"), 1);
});

test("check still accepts a password over 72 bytes hashed before the limit", async (t) => {
    capture(t);
    const long = "x".repeat(80);
    const { store } = memoryStore({ bob: hashOf(long) });

    assert.equal(await checkpw(store, "bob", long), 0);
});

test("add: new, duplicate and too long", async (t) => {
    const output = capture(t);
    const { store, rows } = memoryStore();

    assert.equal(await add(store, "bob", "pw"), 0);
    const hash = rows.get("bob")!;
    assert.equal(bcrypt.compareSync("pw", hash), true);

    assert.equal(await add(store, "bob", "other"), 1);
    assert.equal(rows.get("bob"), hash);
    assert.match(output(), /User already exists/);

    assert.equal(await add(store, "eve", "x".repeat(73)), 2);
    assert.equal(rows.has("eve"), false);
});

test("chpass: known, unknown and too long", async (t) => {
    capture(t);
    const { store, rows } = memoryStore({ bob: hashOf("old") });

    assert.equal(await chpw(store, "bob", "new"), 0);
    assert.equal(bcrypt.compareSync("new", rows.get("bob")!), true);
    assert.equal(await chpw(store, "eve", "new"), 1);
    assert.equal(await chpw(store, "bob", "x".repeat(73)), 2);
    assert.equal(bcrypt.compareSync("new", rows.get("bob")!), true);
});

test("delete: known and unknown", async (t) => {
    capture(t);
    const { store, rows } = memoryStore({ bob: "hash" });

    assert.equal(await del(store, "bob"), 0);
    assert.equal(rows.size, 0);
    assert.equal(await del(store, "bob"), 1);
});

test("ping, list and init", async (t) => {
    capture(t);
    const { store } = memoryStore({}, false);

    assert.equal(await ping(store), 0);
    assert.equal(await init(store), 0);
    assert.equal(await init(store), 1);
    assert.equal(await list(store), 0);

    store.hasSchema = async () => {
        throw new Error("gone");
    };
    assert.equal(await init(store), 2);
});

test("a failed query exits 2, says why, and does not print the hash", async (t) => {
    const output = capture(t);
    const { store } = memoryStore();
    store.create = async (_email, hash) => {
        throw Object.assign(new Error(`insert into users values ('${hash}') - denied`), {
            sqlMessage: "INSERT command denied",
        });
    };

    assert.equal(await add(store, "bob", "pw"), 2);
    assert.match(output(), /INSERT command denied/);
    assert.doesNotMatch(output(), /\$2[aby]\$/);
});

test("info masks the password, and says when there is none", (t) => {
    const output = capture(t);
    const config: DbConfig = {
        driver: "mysql2",
        host: "h",
        port: 3306,
        name: "n",
        user: "u",
        pass: "s3cret",
        tls: { mode: "off" },
    };

    assert.equal(info(config), 0);
    assert.doesNotMatch(output(), /s3cret/);
    assert.match(output(), /\*{8}/);

    info({ ...config, pass: undefined });
    assert.match(output(), /\(not set\)/);
});

test("info shows the TLS mode and CA path, not the certificate", (t) => {
    const output = capture(t);

    info({
        driver: "mysql2",
        host: "h",
        port: 3306,
        name: "n",
        user: "u",
        pass: undefined,
        tls: { mode: "verify-ca", caFile: "/etc/ca.pem", ca: "BEGIN CERTIFICATE" },
    });
    assert.match(output(), /verify-ca/);
    assert.match(output(), /\/etc\/ca\.pem/);
    assert.doesNotMatch(output(), /BEGIN CERTIFICATE/);
});

test("describeError explains TLS failures", () => {
    const text = (code: string) => describeError(Object.assign(new Error("original"), { code }));

    // mysql2's own text names options this tool does not have.
    assert.match(text("PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED"), /AUTH_DB_TLS/);
    assert.doesNotMatch(text("PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED"), /original/);
    assert.match(text("HANDSHAKE_NO_SSL_SUPPORT"), /original.*TLS turned off/);
    assert.match(text("HANDSHAKE_SSL_ERROR"), /original.*AUTH_DB_TLS_CA.*host name/);
});

test("describeError copes with an AggregateError that has no message", () => {
    const inner = [new Error("connect ECONNREFUSED ::1:1"), new Error("connect ECONNREFUSED 127.0.0.1:1")];

    assert.equal(
        describeError(new AggregateError(inner)),
        "connect ECONNREFUSED ::1:1; connect ECONNREFUSED 127.0.0.1:1"
    );
    assert.equal(describeError({ code: "ETIMEDOUT", message: "" }), "ETIMEDOUT");
});
