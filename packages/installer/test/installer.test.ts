import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
    checkDatabaseName,
    genPassword,
    genSql,
    outputFiles,
    writePrivate,
} from "../src/utils";
import { deploy, type System } from "../src/deploy";
import { replaceRuntime } from "../src/vim";

function tmp(t: { after(fn: () => void): void }) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "installer-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

/** A stand-in for the machine, which writes down what is done to it. */
function machine(state: { server?: boolean; users?: string | null; fails?: RegExp }) {
    const calls: string[] = [];
    const system: System = {
        hasServer: async () => state.server ?? false,
        install: async () => void calls.push("install"),
        query: async () => (state.users === undefined ? "" : state.users),
        execute: async (sql) => {
            calls.push(sql.includes("create user") ? "create" : sql);
            if (state.fails?.test(sql)) throw new Error("lost connection");
        },
    };
    return { calls, system };
}

test("a new machine gets MySQL, the users and the files", async (t) => {
    const dir = tmp(t);
    const { calls, system } = machine({});
    assert.deepEqual(await deploy(system, "app", dir), ["root.env", "appro.env", "apprw.env", "db.js"]);
    assert.deepEqual(calls, ["install", "create"]);
    assert.equal(fs.readdirSync(dir).length, 4);
});

test("a fresh server that is already installed is used as it is", async (t) => {
    const { calls, system } = machine({ server: true });
    await deploy(system, "app", tmp(t));
    assert.deepEqual(calls, ["create"]);
});

test("a server that is already set up is not touched", async (t) => {
    for (const users of [null, "appro\n"]) {
        const dir = tmp(t);
        const { calls, system } = machine({ server: true, users });
        await assert.rejects(deploy(system, "app", dir), /already set up.*Nothing was changed/);
        assert.deepEqual(calls, []);
        assert.deepEqual(fs.readdirSync(dir), []);
    }
});

test("files of an earlier run stop it before anything happens", async (t) => {
    const dir = tmp(t);
    fs.writeFileSync(path.join(dir, "root.env"), "old");
    const { calls, system } = machine({});
    await assert.rejects(deploy(system, "app", dir), /Already here.*root\.env/);
    assert.deepEqual(calls, []);
    assert.equal(fs.readFileSync(path.join(dir, "root.env"), "utf8"), "old");
});

test("after a failure it can be run again", async (t) => {
    const dir = tmp(t);
    const { calls, system } = machine({ fails: /create user/ });
    await assert.rejects(deploy(system, "app", dir), /lost connection.*can be run again/s);
    assert.deepEqual(calls, ["install", "create", "drop user if exists appro, apprw;"]);
    assert.deepEqual(fs.readdirSync(dir), []);
});

test("the passwords are kept when they may already be in use", async (t) => {
    const dir = tmp(t);
    const { system } = machine({ fails: /./ });
    await assert.rejects(deploy(system, "app", dir), /Keep root\.env/);
    assert.equal(fs.readdirSync(dir).length, 4);
});

test("passwords do not come from Math.random", (t) => {
    t.mock.method(Math, "random", () => 0.5);
    assert.notEqual(genPassword(12), genPassword(12));
});

test("passwords have the asked length and need no quoting", () => {
    const passwords = Array.from({ length: 200 }, () => genPassword(12));
    for (const password of passwords) {
        assert.match(password, /^[0-9A-Za-z!@#$%^&*()]{12}$/);
    }
    assert.equal(new Set(passwords).size, 200);
});

test("database names that would break the SQL are refused", () => {
    for (const good of ["blogapp", "my-app", "my_app", "42"]) {
        assert.equal(checkDatabaseName(good), null, good);
    }
    for (const bad of ["", "a b", "a`b", "x;drop", "ä", "a".repeat(65), "mysql", "SYS"]) {
        assert.notEqual(checkDatabaseName(bad), null, bad);
    }
});

test("the SQL quotes the name, drops nothing and sets the root password last", () => {
    const sql = genSql("ROOT", "RO", "RW", "my_app-1");
    assert.match(sql, /create database if not exists `my_app-1`;/);
    assert.match(sql, /grant select on `my\\_app-1`\.\* to appro/);
    assert.doesNotMatch(sql, /drop/i);
    assert.match(sql, /appro identified with caching_sha2_password by 'RO'/);
    assert.match(sql, /apprw identified with caching_sha2_password by 'RW'/);
    assert.match(sql.trimEnd().split("\n").at(-1)!, /^alter user root.*'ROOT';$/);
});

test("each .env file has its own user's password", () => {
    const files = outputFiles("app", { root: "p0", appro: "p1", apprw: "p2" });
    assert.match(files["root.env"], /DB_USER = "root"\nDB_PASS = "p0"/);
    assert.match(files["appro.env"], /DB_USER = "appro"\nDB_PASS = "p1"/);
    assert.match(files["apprw.env"], /DB_USER = "apprw"\nDB_PASS = "p2"/);
});

test("files are private and never replace existing ones", (t) => {
    const dir = tmp(t);
    writePrivate(dir, { "a.env": "a" }, {});
    assert.equal(fs.statSync(path.join(dir, "a.env")).mode & 0o777, 0o600);

    assert.throws(() => writePrivate(dir, { "b.env": "b", "a.env": "new" }, {}), /EEXIST/);
    assert.equal(fs.readFileSync(path.join(dir, "a.env"), "utf8"), "a");
    assert.deepEqual(fs.readdirSync(dir), ["a.env"]);
});

test("c-vim keeps the previous setup and the user's own settings", (t) => {
    const home = tmp(t);
    const runtime = path.join(home, ".vim_runtime");
    const clone = (name: string) => {
        fs.mkdirSync(path.join(home, name));
        fs.writeFileSync(path.join(home, name, "version"), name);
        return path.join(home, name);
    };

    assert.deepEqual(replaceRuntime(home, clone("first"), "1"), []);
    assert.equal(fs.readFileSync(path.join(runtime, "my_configs.vim"), "utf8"), "set nu\n");

    fs.writeFileSync(path.join(runtime, "my_configs.vim"), "set nu\nset mine");
    fs.writeFileSync(path.join(home, ".vimrc"), "old");
    const backups = replaceRuntime(home, clone("second"), "2");

    assert.deepEqual(backups, [path.join(home, ".vimrc.bak-2"), `${runtime}.bak-2`]);
    assert.equal(fs.readFileSync(backups[0]!, "utf8"), "old");
    assert.equal(fs.readFileSync(path.join(runtime, "version"), "utf8"), "second");
    assert.equal(fs.readFileSync(path.join(runtime, "my_configs.vim"), "utf8"), "set nu\nset mine");
});
