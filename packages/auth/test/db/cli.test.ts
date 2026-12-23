/**
 * The real CLI against a real MySQL or MariaDB server: `pnpm run test:db`.
 *
 * Needs AUTH_DB_HOST, AUTH_DB_USER and AUTH_DB_NAME (and usually AUTH_DB_PORT
 * and AUTH_DB_PASS) pointing at a throwaway database. It refuses to run if a
 * `users` table already exists, so it never touches real data. AUTH_DB_TLS and
 * AUTH_DB_TLS_CA are honoured; make the CA path absolute, because the CLI runs
 * in a temporary directory.
 */

import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { after, before, test } from "node:test";

import type { Knex } from "knex";

import { connect, parseConfig } from "../../src/db.ts";
import { runBin } from "../helpers.ts";

const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => name.startsWith("AUTH_DB_"))
) as Record<string, string>;

const auth = (...args: string[]) => runBin("auth", args, env);

let db: Knex | undefined;
let mayDrop = false;

before(async () => {
    const missing = ["AUTH_DB_HOST", "AUTH_DB_USER", "AUTH_DB_NAME"].filter((n) => !env[n]);
    if (missing.length) {
        throw new Error(`test:db needs a throwaway database; not set: ${missing.join(", ")}`);
    }

    db = connect(parseConfig(env));

    if (await db.schema.hasTable("users")) {
        throw new Error(`refusing to run: ${env.AUTH_DB_NAME} already has a users table`);
    }
    mayDrop = true;
});

after(async () => {
    if (mayDrop) await db?.schema.dropTableIfExists("users");
    await db?.destroy();
});

async function expectCode(code: number, ...args: string[]) {
    const res = await auth(...args);
    const detail = `auth ${args.join(" ")}\n${res.stdout}${res.stderr}`;
    assert.equal(res.timedOut, false, `hung: ${detail}`);
    assert.equal(res.code, code, detail);
    return res;
}

// One sequence: each step depends on the state the previous one left.
test("the full command sequence", async (t) => {
    // Without this, a failed `before` would still run commands on that database.
    assert.ok(mayDrop, "setup failed");

    await t.test("the connection is encrypted exactly when asked for", async () => {
        const [[row]] = await db!.raw("SHOW STATUS LIKE 'Ssl_cipher'");
        assert.equal(row.Value !== "", (env.AUTH_DB_TLS || "off") !== "off", `cipher: "${row.Value}"`);
    });

    await t.test("before init", async () => {
        await expectCode(0, "ping");
        const res = await expectCode(2, "list");
        assert.match(res.stderr, /schema has not been created/);
    });

    await t.test("init", async () => {
        await expectCode(0, "init");
        await expectCode(1, "init");
        await expectCode(0, "list");
    });

    await t.test("add", async () => {
        await expectCode(0, "add", "bob", "first-pass");
        const res = await expectCode(1, "add", "bob", "other-pass");
        assert.match(res.stderr, /User already exists/);
        assert.doesNotMatch(res.stdout + res.stderr, /\$2[aby]\$/);
    });

    await t.test("check", async () => {
        await expectCode(0, "check", "bob", "first-pass");
        await expectCode(1, "check", "bob", "other-pass");
        await expectCode(1, "check", "nobody", "first-pass");
    });

    await t.test("chpass changes the hash and updated_at only", async () => {
        const read = () => db!("users").where({ email: "bob" }).first();
        const old = await read();

        // The column has one-second precision.
        await sleep(1_500);
        await expectCode(0, "chpass", "bob", "second-pass");

        const now = await read();
        assert.notEqual(now.hash, old.hash);
        assert.ok(now.updated_at > old.updated_at, "updated_at did not move");
        assert.deepEqual(now.created_at, old.created_at);

        await expectCode(0, "check", "bob", "second-pass");
        await expectCode(1, "check", "bob", "first-pass");
        await expectCode(1, "chpass", "nobody", "second-pass");
    });

    // The missing `await` hung about half of all runs, so ten is plenty.
    await t.test("list and check always exit", async () => {
        for (let i = 0; i < 10; i++) {
            await expectCode(0, "list");
            await expectCode(0, "check", "bob", "second-pass");
        }
    });

    await t.test("delete, and its alias del", async () => {
        await expectCode(0, "delete", "bob");
        await expectCode(1, "delete", "bob");
        await expectCode(0, "add", "eve", "pass");
        await expectCode(0, "del", "eve");
    });
});
