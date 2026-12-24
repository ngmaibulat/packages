import assert from "node:assert";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { DatabaseSync } from "node:sqlite";

import { simpleParser } from "mailparser";

import { takeRecipients } from "../src/message.ts";
import { checkQuery } from "../src/template/rows.ts";
import { compileTemplate } from "../src/template/template.ts";
import { sendeml, smtpServer } from "./helpers.ts";

const TEMPLATE = "From: me@example.com\nTo: {{name}} <{{email}}>\nSubject: Welcome, {{name}}\n\nHello {{name}}, no {{n}}\n";
const ROWS = [
    { name: "Айгүл", email: "a@example.com", n: 1 },
    { name: "Zoë <b>", email: "b@example.com", n: 2.5 },
];

async function tmp(t: TestContext, rows: unknown = ROWS, template = TEMPLATE) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sendeml-gen-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    for (const sub of ["out", "out2", "sent"]) await fs.mkdir(path.join(dir, sub));
    await fs.writeFile(path.join(dir, "t.txt"), template);
    await fs.writeFile(path.join(dir, "t.html"), "<p>Hello {{name}}</p>");
    await fs.writeFile(path.join(dir, "rows.json"), JSON.stringify(rows));
    return dir;
}

const GEN = ["gen", "-t", "t.txt", "-o", "out"];
const JSON_ARGS = [...GEN, "-j", "rows.json"];
const ls = async (dir: string, sub = "out") => (await fs.readdir(path.join(dir, sub))).sort();

function database(file: string) {
    const db = new DatabaseSync(file);
    db.exec("CREATE TABLE users (name TEXT, email TEXT, n REAL, big INTEGER, gone TEXT, bin BLOB)");
    const insert = db.prepare("INSERT INTO users VALUES (?, ?, ?, 9007199254740993, NULL, x'00')");
    for (const { name, email, n } of ROWS) insert.run(name, email, n);
    db.close();
}

test("gen writes one readable message for each row", async (t) => {
    const rows = [ROWS[0], { ...ROWS[1], name: "Zoë & <b>" }];
    const dir = await tmp(t, rows, TEMPLATE.replace("{{name}} <", "<"));
    const res = await sendeml(dir, 1, [...JSON_ARGS, "--html", "t.html"]);

    assert.equal(res.code, 0, res.err);
    assert.deepEqual(await ls(dir), ["0001.eml", "0002.eml"]);

    assert.doesNotMatch(await fs.readFile(path.join(dir, "out", "0001.eml"), "latin1"), /[^\r]\n/);
    const [one, two] = await Promise.all(
        ["0001.eml", "0002.eml"].map(async (name) => simpleParser(await fs.readFile(path.join(dir, "out", name))))
    );
    assert.equal(one.subject, "Welcome, Айгүл");
    assert.equal(one.text, "Hello Айгүл, no 1\n");
    assert.equal(one.html, "<p>Hello Айгүл</p>");
    assert.equal(two.subject, "Welcome, Zoë & <b>");
    assert.equal(two.text, "Hello Zoë & <b>, no 2.5\n");
    assert.equal(two.html, "<p>Hello Zoë &amp; &lt;b&gt;</p>");
    assert.ok(one.messageId && one.date);
});

test("JSON and SQLite give the same messages, and the database is not changed", async (t) => {
    const rows = ROWS.map((row) => ({ ...row, name: row.name.replace(/ <.*/, "") }));
    const dir = await tmp(t, rows);
    const file = path.join(dir, "app.db");
    database(file);
    const before = await fs.readFile(file);

    const sql = "SELECT replace(name, ' <b>', '') AS name, email, n FROM users;";
    const results = await Promise.all([
        sendeml(dir, 1, [...JSON_ARGS, "--html", "t.html"]),
        sendeml(dir, 1, ["gen", "-t", "t.txt", "--html", "t.html", "-o", "out2", "--sqlite", "app.db", "--query", sql]),
    ]);
    for (const res of results) assert.equal(res.code, 0, res.err);

    /** Without what differs from one run to the next. */
    const read = async (sub: string, name: string) => {
        const text = await fs.readFile(path.join(dir, sub, name), "utf8");
        const boundary = /boundary="([^"]+)"/.exec(text)![1];
        return text.replaceAll(boundary, "B").replace(/^(Date|Message-ID):.*$/gm, "$1");
    };
    assert.deepEqual(await ls(dir, "out2"), ["0001.eml", "0002.eml"]);
    for (const name of await ls(dir)) assert.equal(await read("out", name), await read("out2", name));
    assert.deepEqual(await fs.readFile(file), before);
});

test("a problem with the database or the query exits 2 and changes nothing", async (t) => {
    const dir = await tmp(t);
    const file = path.join(dir, "app.db");
    database(file);
    const before = await fs.readFile(file);
    const ok = "SELECT name, email, n FROM users";

    const cases: [string, string, RegExp][] = [
        ["missing.db", ok, /Cannot read the data/],
        ["app.db", "SELECT nope FROM users", /no such column/],
        ["app.db", "DELETE FROM users", /single SELECT/],
        ["app.db", `${ok}; DELETE FROM users`, /single SELECT/],
        ["app.db", "WITH x AS (SELECT 1) DELETE FROM users", /readonly/],
        ["app.db", `${ok} WHERE 0`, /no rows/],
        ["app.db", "SELECT name, email, n, gone FROM users", /Row 1: gone is NULL/],
        ["app.db", "SELECT name, email, n, bin FROM users", /Row 1: bin is binary/],
    ];
    await Promise.all(
        cases.map(async ([db, sql, message]) => {
            const res = await sendeml(dir, 1, [...GEN, "--sqlite", db, "--query", sql]);
            assert.equal(res.code, 2, sql);
            assert.match(res.err, message, sql);
        })
    );
    assert.deepEqual(await ls(dir), []);
    assert.deepEqual(await fs.readFile(file), before);
    await assert.rejects(fs.stat(path.join(dir, "missing.db")));
});

test("checkQuery reads literals and comments as SQLite does", () => {
    for (const sql of [
        "select 1",
        " SELECT ';' ;; ",
        "-- first\nSELECT 'it''s;' /* ; */ FROM [a;b]",
        'SELECT ";" -- ; DELETE',
        "WITH a AS (SELECT 1) SELECT * FROM a",
    ]) {
        assert.doesNotThrow(() => checkQuery(sql), sql);
    }
    for (const sql of ["", "PRAGMA x", "ATTACH 'a' AS b", "SELECT '--'; DROP TABLE a", "/* SELECT */ DROP TABLE a", "selected"]) {
        assert.throws(() => checkQuery(sql), /single SELECT/, sql);
    }
});

test("a bad third row writes no files and is named", async (t) => {
    const good = { name: "n", email: "a@example.com", n: 1 };
    for (const bad of [{ name: "n", n: 1 }, { ...good, name: null }, "text", { ...good, email: "none" }]) {
        const dir = await tmp(t, [good, good, bad]);
        const res = await sendeml(dir, 1, JSON_ARGS);
        assert.equal(res.code, 2);
        assert.match(res.err, /^Row 3: /);
        assert.deepEqual(await ls(dir), []);
    }
});

test("data adds no header and no recipient", async () => {
    const make = compileTemplate("From: me@example.com\nTo: {{name}} <{{email}}>\nCc: {{cc}}\nSubject: S {{s}}\n\nx");
    const good = { name: "Ann", email: "a@example.com", cc: "c@example.com", s: "s" };
    assert.equal(make(good, 0).to?.length, 1);

    for (const bad of [
        { email: "a@example.com\nBcc: evil@example.com" },
        { cc: "c@example.com\r\n evil@example.com" },
        { cc: "c@example.com, evil@example.com" },
        { cc: "c@example.com; evil@example.com" },
        { cc: "g: c@example.com, evil@example.com;" },
        { cc: "c@example.com evil@example.com" },
        { name: "x@example.com>, Ann" },
        { email: "a@example.com>, <evil@example.com" },
        { cc: "" },
    ]) {
        assert.throws(() => make({ ...good, ...bad }, 0), /^Error: Row 1: /, JSON.stringify(bad));
    }
    assert.equal(make({ ...good, s: "a\r\nBcc: evil@example.com" }, 0).subject, "S a Bcc: evil@example.com");
});

test("mistakes in the template", () => {
    const cases: [string, RegExp][] = [
        ["From: a@example.com", /empty line/],
        ["To: a@example.com\n\nx", /no From/],
        ["From: a@example.com\nBcc: b@example.com\n\nx", /Not a header.*Bcc/],
        ["From: a@example.com\nconstructor: b\n\nx", /Not a header/],
        ["From: a@example.com\nfrom: b@example.com\n\nx", /two headers/],
        ["From: a@example.com\n\n{{#if x}}", /Mistake in the text template/],
    ];
    for (const [source, message] of cases) assert.throws(() => compileTemplate(source), message);

    const folded = compileTemplate("From: a@example.com\r\nSubject: one\r\n  two\r\n\r\nline\r\n\r\nend");
    assert.equal(folded({}, 0).subject, "one two");
    assert.equal(folded({}, 0).text, "line\r\n\r\nend");
});

test("gen refuses a directory that is missing or not empty, and unclear sources", async (t) => {
    const dir = await tmp(t, [{ name: "n", email: "a@example.com", n: 1 }]);
    await fs.writeFile(path.join(dir, "sent", "old.eml"), "x");
    const cases = [
        ["gen", "-t", "t.txt", "-j", "rows.json", "-o", "missing"],
        ["gen", "-t", "t.txt", "-j", "rows.json", "-o", "sent"],
        ["gen", "-t", "missing.txt", "-j", "rows.json", "-o", "out"],
        GEN,
        [...JSON_ARGS, "--sqlite", "x", "--query", "SELECT 1"],
        [...JSON_ARGS, "--query", "SELECT 1"],
        [...GEN, "--sqlite", "x"],
    ];
    await Promise.all(cases.map(async (args) => assert.equal((await sendeml(dir, 1, args)).code, 2, args.join(" "))));
    assert.deepEqual(await ls(dir), []);
    assert.deepEqual(await ls(dir, "sent"), ["old.eml"]);
});

test("gen, then senddir --headerRcpt: each message goes to its own recipient", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, [
        { name: "Ann", email: "a@example.com", n: 1 },
        { name: "Bob", email: "b@example.com", n: 2 },
    ]);
    assert.equal((await sendeml(dir, 1, JSON_ARGS)).code, 0);
    const res = await sendeml(dir, server.port, ["senddir", "-d", "out", "-m", "sent", "--headerRcpt", "-s", "sender@example.com"]);

    assert.equal(res.code, 0, res.err);
    assert.deepEqual(
        server.commands.filter((c) => /^RCPT/.test(c)),
        ["RCPT TO:<a@example.com>", "RCPT TO:<b@example.com>"]
    );
    assert.match(server.messages[1].toString(), /Hello Bob/);
});

const BCC =
    "From: a@example.com\r\nTo: Ann <ann@example.com>, g: x@example.com, y@example.com;\r\n" +
    "bcc: hidden@example.com,\r\n\tsecret@example.com\r\nCC: ann@example.com\r\nSubject: caf\xe9\r\n\r\nBcc: in the body\r\n";

test("takeRecipients removes Bcc and nothing else", () => {
    const { eml, rcpt } = takeRecipients(Buffer.from(BCC, "latin1"));
    assert.deepEqual(rcpt, ["ann", "x", "y", "hidden", "secret"].map((user) => `${user}@example.com`));
    assert.equal(eml.toString("latin1"), BCC.replace(/bcc:.*\r\n\t.*\r\n/, ""));
    assert.throws(() => takeRecipients(Buffer.from("To: undisclosed-recipients:;\r\n\r\nx")), /no recipient/);
});

test("--headerRcpt sends to Bcc without showing it, and skips a file without a recipient", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t);
    await fs.writeFile(path.join(dir, "out", "1.eml"), "Subject: nobody\r\n\r\nx\r\n");
    await fs.writeFile(path.join(dir, "out", "2.eml"), BCC, "latin1");

    const sent = await sendeml(dir, server.port, ["send", "-f", "out/2.eml", "--headerRcpt", "-s", "sender@example.com"]);
    assert.equal(sent.code, 0, sent.err);
    assert.equal(server.commands.filter((c) => /^RCPT/.test(c)).length, 5);
    assert.doesNotMatch(server.messages[0].toString(), /hidden|secret/);

    const none = await sendeml(dir, server.port, ["send", "-f", "out/1.eml", "--headerRcpt", "-s", "sender@example.com"]);
    assert.equal(none.code, 2);

    const all = await sendeml(dir, server.port, ["senddir", "-d", "out", "-m", "sent", "--headerRcpt", "-s", "sender@example.com"]);
    assert.equal(all.code, 1);
    assert.match(all.out, /1 sent, 0 temporary, 0 permanent, 1 unusable/);
    assert.deepEqual(await ls(dir), ["1.eml"]);
});

test("--headerRcpt and -r exclude each other", async (t) => {
    const args = ["send", "-f", "t.txt", "--headerRcpt", "-s", "sender@example.com", "-r", "recipient@example.com"];
    const res = await sendeml(await tmp(t), 1, args);
    assert.equal(res.code, 2);
    assert.match(res.err, /cannot be used with/);
});
