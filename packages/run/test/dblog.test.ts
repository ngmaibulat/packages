import test from "node:test";
import assert from "node:assert/strict";

import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

import { DBLog } from "@/logging/dblog";

async function tempDB() {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "run-dblog-"));
    return { dir, db: new DBLog(dir) };
}

test("constructor creates run.db and the runlog table", async (t) => {
    const { dir, db } = await tempDB();
    t.after(() => fs.rm(dir, { recursive: true, force: true }));

    assert.ok(existsSync(path.join(dir, "run.db")));
    assert.deepEqual(db.getLogs(), [], "a fresh database has no rows");
});

test("insertLog round-trips a record", async (t) => {
    const { dir, db } = await tempDB();
    t.after(() => fs.rm(dir, { recursive: true, force: true }));

    db.insertLog("/work", "ls", ["-l", "-a"], "run-1.log", "/work/.env", 0);

    const rows = db.getLogs();
    assert.equal(rows.length, 1);

    const row = rows[0];
    assert.equal(row.cwd, "/work");
    assert.equal(row.cmd, "ls");
    assert.equal(row.envfile, "/work/.env");
    assert.equal(row.rc, 0);
    assert.equal(
        row.output,
        "run-1.log",
        "the output column stores the log file name, not the output itself"
    );
    assert.deepEqual(JSON.parse(row.args), ["-l", "-a"], "args are stored as JSON");
    assert.ok(row.id > 0);
    assert.ok(row.dt, "dt is defaulted by sqlite");
});

test("getLogs returns newest first", async (t) => {
    const { dir, db } = await tempDB();
    t.after(() => fs.rm(dir, { recursive: true, force: true }));

    db.insertLog(".", "first", [], "a.log", "", 0);
    db.insertLog(".", "second", [], "b.log", "", 1);
    db.insertLog(".", "third", [], "c.log", "", 2);

    assert.deepEqual(
        db.getLogs().map((row) => row.cmd),
        ["third", "second", "first"]
    );
});

test("insertLog preserves a non-zero exit code", async (t) => {
    const { dir, db } = await tempDB();
    t.after(() => fs.rm(dir, { recursive: true, force: true }));

    db.insertLog(".", "false", [], "a.log", "", 42);
    assert.equal(db.getLogs()[0].rc, 42);
});

test("getOne looks a record up by id", async (t) => {
    const { dir, db } = await tempDB();
    t.after(() => fs.rm(dir, { recursive: true, force: true }));

    db.insertLog(".", "ping", ["-c", "1"], "ping.log", "", 0);
    const id = db.getLogs()[0].id;

    const row = db.getOne(id);
    assert.equal(row.cmd, "ping");
    assert.equal(row.output, "ping.log");

    assert.equal(db.getOne(9999), undefined, "an unknown id yields no row");
});

test("a second DBLog on the same dir sees existing rows", async (t) => {
    const { dir, db } = await tempDB();
    t.after(() => fs.rm(dir, { recursive: true, force: true }));

    db.insertLog(".", "ls", [], "a.log", "", 0);

    const reopened = new DBLog(dir);
    assert.equal(reopened.getLogs().length, 1, "CREATE TABLE IF NOT EXISTS is reused");
});

test("the log can be read while another process writes to it", async (t) => {
    const { dir, db } = await tempDB();
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    db.insertLog(".", "first", [], "a.log", "", 0);

    const writer = new DatabaseSync(path.join(dir, "run.db"));
    t.after(() => writer.close());
    writer.exec("BEGIN EXCLUSIVE");

    const started = Date.now();
    const reader = new DBLog(dir, { create: false });
    assert.equal(reader.getLogs()[0].cmd, "first");
    assert.equal(reader.getOne(1)?.cmd, "first");
    assert.ok(Date.now() - started < 5000, "did not wait for the writer");
});

test("a database from an earlier version keeps its rows and gets the new mode", async (t) => {
    const { dir, db } = await tempDB();
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    db.insertLog(".", "old", [], "a.log", "", 0);
    db.close();

    const file = new DatabaseSync(path.join(dir, "run.db"));
    file.exec("PRAGMA journal_mode = DELETE");
    file.close();

    const again = new DBLog(dir);
    again.insertLog(".", "new", [], "b.log", "", 0);
    assert.deepEqual(again.getLogs().map((row) => row.cmd), ["new", "old"]);
    again.close();

    const check = new DatabaseSync(path.join(dir, "run.db"));
    assert.equal(check.prepare("PRAGMA journal_mode").get()?.journal_mode, "wal");
    check.close();
});

test("reading creates nothing, and an empty file has no rows", async (t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "run-dblog-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));

    assert.deepEqual(new DBLog(dir, { create: false }).getLogs(), []);
    assert.deepEqual(await fs.readdir(dir), []);

    // Another process has just made it, and not its table yet.
    await fs.writeFile(path.join(dir, "run.db"), "");
    const db = new DBLog(dir, { create: false });
    assert.deepEqual(db.getLogs(), []);
    assert.equal(db.getOne(1), undefined);
});

test("logview and output say in one line why the log cannot be read", async (t) => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "run-dblog-"));
    t.after(() => fs.rm(home, { recursive: true, force: true }));
    const logs = path.join(home, ".local/state/ngm/logs");
    await fs.mkdir(logs, { recursive: true });
    await fs.writeFile(path.join(logs, "run.db"), "not a database ".repeat(100));
    const root = path.resolve(import.meta.dirname, "..");

    for (const args of [["logview"], ["output", "1"]]) {
        const [name, ...rest] = args;
        const cli = path.join(root, `src/cli/${name}.ts`);
        const res = spawnSync(
            process.execPath,
            ["--no-warnings", "--import", path.join(root, "test/register.ts"), cli, ...rest],
            { env: { ...process.env, HOME: home }, encoding: "utf8" }
        );
        assert.equal(res.status, 1, name);
        assert.match(res.stderr, /^Cannot read the log database: .*\n$/, name);
    }
});

test("runs starting together make one complete log, and leave no other files", async (t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "run-dblog-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    const root = path.resolve(import.meta.dirname, "..");
    const code = `
        const { DBLog } = await import(${JSON.stringify(path.join(root, "src/logging/dblog.ts"))});
        const db = new DBLog(process.argv[1]);
        db.insertLog(".", "cmd", [], "a.log", "", 0);
        db.close();`;

    const codes = await Promise.all(
        Array.from({ length: 6 }, () => {
            const child = spawn(
                process.execPath,
                ["--no-warnings", "--import", path.join(root, "test/register.ts"), "--input-type=module", "-e", code, dir],
                { stdio: "inherit" }
            );
            return new Promise((resolve) => child.on("close", resolve));
        })
    );

    assert.deepEqual(codes, [0, 0, 0, 0, 0, 0]);
    const db = new DBLog(dir, { create: false });
    assert.equal(db.getLogs().length, 6);
    db.close();
    assert.deepEqual((await fs.readdir(dir)).filter((name) => !/^run\.db(-wal|-shm)?$/.test(name)), []);
});
