import assert from "node:assert";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { stripVTControlCharacters } from "node:util";

import { takeRecipients } from "../src/message.ts";
import { compileTemplate } from "../src/template/template.ts";
import { moveInto } from "../src/utils/dir.ts";
import { sendeml, smtpServer } from "./helpers.ts";

const EML = "Subject: t\r\n\r\nhi\r\n";
const TO = ["-s", "me@x.com", "-r", "ann@x.com"];
const SENDDIR = ["senddir", "-d", "in", "-m", "out"];
const HSEND = ["hsenddir", "-d", "in", "-m", "out"];
const isRoot = process.getuid?.() === 0;

async function tmp(t: TestContext, files: Record<string, string | Buffer> = {}) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sendeml-review3-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    for (const sub of ["in", "out"]) await fs.mkdir(path.join(dir, sub));
    for (const [name, data] of Object.entries(files)) await fs.writeFile(path.join(dir, name), data);
    return dir;
}

const ls = async (dir: string, sub: string) => (await fs.readdir(path.join(dir, sub))).sort();
const envelope = (commands: string[]) => commands.filter((line) => /^(MAIL|RCPT)/.test(line));

function queueFile(eml: string, users: string[], from = "me"): Buffer {
    const addr = (user: string) => ({ user, host: user && "x.com" });
    const head = Buffer.from(
        JSON.stringify({ queue_time: 1700000000000, rcpt_to: users.map(addr), mail_from: addr(from) })
    );
    const len = Buffer.alloc(4);
    len.writeUInt32BE(head.length);
    return Buffer.concat([len, head, Buffer.from(eml)]);
}

test("two addresses without a comma, or a double @, are refused", async (t) => {
    const server = await smtpServer(t);
    const bad = ["ann@x.com bob@y.com", "ann@@x.com", "Ann <ann@x.com bob@y.com>"];

    for (const to of bad) {
        const dir = await tmp(t, { "in/1.eml": `To: ${to}, carol@z.com\r\n${EML}` });
        const option = await sendeml(dir, server.port, ["send", "-f", "in/1.eml", "-s", "me@x.com", "-r", to]);
        assert.equal(option.code, 2, to);
        const header = await sendeml(dir, server.port, [...SENDDIR, "-s", "me@x.com", "--headerRcpt"]);
        assert.equal(header.code, 1, to);
        assert.match(header.err, /Not an address/);
        assert.deepEqual(await ls(dir, "in"), ["1.eml"]);
    }

    assert.deepEqual(envelope(server.commands), []);
});

test("a quoted user may have spaces, commas and @", () => {
    const to = '"john doe"@x.com, "a,b"@x.com, "a@b"@x.com, "a\\"b"@x.com';
    assert.deepEqual(takeRecipients(Buffer.from(`To: ${to}\r\n\r\nhi`)).rcpt, to.split(/, /));
});

test("hsenddir quotes a user that needs it, and leaves existing quotes alone", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, {
        "in/1": queueFile(EML, ["john doe", "a,b", "a@b", '"jane doe"', "plain+tag"], "j d"),
        "in/2": queueFile(EML, ["ann"], ""),
    });
    const res = await sendeml(dir, server.port, HSEND);
    assert.equal(res.code, 0, res.err);
    assert.deepEqual(envelope(server.commands), [
        'MAIL FROM:<"j d"@x.com>',
        'RCPT TO:<"john doe"@x.com>',
        'RCPT TO:<"a,b"@x.com>',
        'RCPT TO:<"a@b"@x.com>',
        'RCPT TO:<"jane doe"@x.com>',
        "RCPT TO:<plain+tag@x.com>",
        "MAIL FROM:<>",
        "RCPT TO:<ann@x.com>",
    ]);
});

test("every accepted recipient is recognised, however its address is written", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, { "m.eml": EML });
    const to = ["Ann@X.COM", "ann@bücher.example", '"ann"@x.com', "ann@[127.0.0.1]", "ann@x.com", "ann@x.com"];
    const res = await sendeml(dir, server.port, ["send", "-f", "m.eml", "-s", "me@x.com", ...to.flatMap((a) => ["-r", a])]);
    assert.equal(res.code, 0, res.err);
});

test("send and senddir need a sender and a recipient; ping does not", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, { "in/1.eml": EML });

    for (const command of [["send", "-f", "in/1.eml"], SENDDIR]) {
        const noRcpt = await sendeml(dir, server.port, [...command, "-s", "me@x.com"]);
        assert.equal(noRcpt.code, 2);
        assert.match(noRcpt.err, /-r.*--headerRcpt/);
        const noSender = await sendeml(dir, server.port, [...command, "-r", "ann@x.com"]);
        assert.equal(noSender.code, 2);
        assert.match(noSender.err, /--sender/);
    }

    assert.equal(server.connections(), 0);
    assert.equal((await sendeml(dir, server.port, ["ping"])).code, 0);
});

test("a queue file without a message stays", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, { "in/1": queueFile("", ["ann"]) });
    const res = await sendeml(dir, server.port, HSEND);
    assert.equal(res.code, 1);
    assert.match(res.err, /message is empty/);
    assert.deepEqual(await ls(dir, "in"), ["1"]);
    assert.equal(server.messages.length, 0);
});

test("files of one name that are moved at the same time are all kept", async (t) => {
    const dir = await tmp(t);
    const sources = Array.from({ length: 20 }, (_, n) => path.join(dir, String(n), "1.eml"));

    for (const file of sources) {
        await fs.mkdir(path.dirname(file));
        await fs.writeFile(file, file);
    }

    const moved = await Promise.all(sources.map((file) => moveInto(file, path.join(dir, "out"))));
    assert.deepEqual(await Promise.all(moved.map((file) => fs.readFile(file!, "utf8"))), sources);
});

test("a directory of the same name does not prevent a move", async (t) => {
    const dir = await tmp(t, { "in/1.eml": EML });
    await fs.mkdir(path.join(dir, "out/1.eml"));
    assert.equal(await moveInto(path.join(dir, "in/1.eml"), path.join(dir, "out")), path.join(dir, "out/1-1.eml"));
});

test("a move that fails leaves nothing behind", async (t) => {
    const dir = await tmp(t);
    assert.equal(await moveInto(path.join(dir, "in/missing.eml"), path.join(dir, "out")), null);
    assert.deepEqual(await ls(dir, "out"), []);
});

test("--headerRcpt sends a re-sent message to its Resent recipients, and hides Bcc", () => {
    const take = (head: string) => takeRecipients(Buffer.from(`${head}\r\n\r\nhi`));
    const { eml, rcpt } = take("Resent-To: new@x.com\r\nResent-Bcc: secret@x.com\r\nTo: old@x.com\r\nBcc: old2@x.com");
    assert.deepEqual(rcpt, ["new@x.com", "secret@x.com"]);
    assert.equal(eml.toString(), "Resent-To: new@x.com\r\nTo: old@x.com\r\n\r\nhi");
    assert.throws(() => take("Resent-Bcc: bob\r\nTo: a@x.com"), /Resent-Bcc.*bob/);
});

test("a server cannot control the terminal", async (t) => {
    // C0, the 8-bit form of CSI, and several lines.
    const answer = "550-\x1b[2J one\r\n550 \u009b2J two\r\n";
    const server = net.createServer((socket) => {
        socket.on("error", () => {});
        socket.write("220 \x1b]0;hello\x07\r\n");
        socket.on("data", (data) => socket.write(/^RCPT/.test(String(data)) ? answer : "250 ok\r\n"));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.close());
    const { port } = server.address() as net.AddressInfo;
    const dir = await tmp(t, { "in/1.eml": EML });

    for (const command of [["send", "-f", "in/1.eml"], SENDDIR, ["ping"]]) {
        for (const debug of [[], ["--debug"]]) {
            const res = await sendeml(dir, port, [...command, ...TO, ...debug], { LOG_CLI: "1" });
            const label = [command[0], ...debug].join(" ");
            assert.equal(res.code, 1, label);
            assert.doesNotMatch(res.out + res.err, /[\x00-\x09\x0b-\x1f\x7f-\x9f]/, label);
            assert.match(res.err, /one.* two/, label);
            assert.equal(/C: RCPT TO/.test(res.out), debug.length > 0, label);
        }
    }
});

test("--max counts the messages that were sent", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, {
        "in/1.eml": "",
        "in/2.eml": "",
        "in/3.eml": EML,
        "in/4.eml": EML,
        "in/5.eml": EML,
    });
    const res = await sendeml(dir, server.port, [...SENDDIR, ...TO, "--max", "2"]);
    assert.match(res.out, /^2 sent, 0 temporary, 0 permanent, 2 unusable$/m);
    assert.deepEqual(await ls(dir, "out"), ["3.eml", "4.eml"]);
});

test("an entry that cannot be inspected does not stop the others", async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, { "in/1.eml": EML });
    await fs.symlink("0.eml", path.join(dir, "in/0.eml"));

    const listed = await sendeml(dir, 1, ["ls", "-d", "in"]);
    assert.equal(listed.code, 1);
    assert.match(listed.err, /ELOOP/);
    assert.match(stripVTControlCharacters(listed.out), /Subject[^]* t /);

    const res = await sendeml(dir, server.port, [...SENDDIR, ...TO]);
    assert.equal(res.code, 1);
    assert.match(res.err, /ELOOP/);
    assert.match(res.out, /1 sent, .* 1 unusable/);
    assert.deepEqual(await ls(dir, "out"), ["1.eml"]);
});

test("no permission exits 2", { skip: isRoot }, async (t) => {
    const server = await smtpServer(t);
    const dir = await tmp(t, { "in/1.eml": EML, "a.eml": EML });
    await fs.mkdir(path.join(dir, "p/out"), { recursive: true });
    const run = (...args: string[]) => sendeml(dir, server.port, args);

    await fs.chmod(path.join(dir, "a.eml"), 0);
    await fs.chmod(path.join(dir, "p"), 0);

    try {
        for (const args of [
            ["send", "-f", "a.eml", ...TO],
            ["send", "-f", "p/a.eml", ...TO],
            ["senddir", "-d", "in", "-m", "p/out", ...TO],
            ["senddir", "-d", "p/out", "-m", "out", ...TO],
            ["ls", "-d", "p/out"],
        ]) {
            const res = await run(...args);
            assert.equal(res.code, 2, args.join(" "));
            assert.match(res.err, /EACCES/);
        }

        // Files can be made in it, but not listed.
        await fs.chmod(path.join(dir, "in"), 0o300);
        assert.equal((await run(...SENDDIR, ...TO)).code, 2);
    } finally {
        await fs.chmod(path.join(dir, "p"), 0o700);
        await fs.chmod(path.join(dir, "in"), 0o700);
    }

    assert.equal(server.connections(), 0);
});

const render = (template: string, ...rows: Record<string, unknown>[]) =>
    rows.map(compileTemplate(template, undefined, rows));
const body = (text: string, ...rows: Record<string, unknown>[]) =>
    render(`From: a@x.com\n\n${text}`, ...rows).map((message) => message.text);

test("gen takes a list that is empty in every row", () => {
    const list = "{{#each items}}{{#if sale}}S{{/if}}{{name}}{{/each}}";
    assert.deepEqual(body(list, { items: [] }, { items: null }), ["", ""]);
    assert.deepEqual(body(`{{#each groups}}${list}{{/each}}`, { groups: [{ items: [] }] }), [""]);
    assert.deepEqual(body("{{#with x}}{{#if y}}y{{/if}}{{else}}-{{/with}}", { x: null }), ["-"]);
    assert.deepEqual(body("{{#each l as |i|}}{{#each i.subs}}{{#if z}}z{{/if}}{{/each}}{{/each}}", { l: [{ subs: [] }] }), [""]);

    // Mistakes are still found: in a list with items, around an empty one, and after {{else}}.
    assert.throws(() => body(list, { items: [{ name: "n" }] }), /no row has: sale/);
    assert.throws(() => body("{{#each itms}}{{#if sale}}{{/if}}{{/each}}", { items: [] }), /no row has: itms/);
    assert.throws(() => body("{{#each items}}{{else}}{{#if nme}}{{/if}}{{/each}}", { items: [] }), /no row has: nme/);
});

test("gen takes an address found with lookup, but not two of them", () => {
    const to = (template: string, row: Record<string, unknown>) =>
        render(`From: a@x.com\nTo: ${template}\n\nhi`, row)[0].to?.map(({ address }) => address);

    assert.deepEqual(to("{{lookup m team}}", { m: { sales: "s@x.com" }, team: "sales" }), ["s@x.com"]);
    assert.deepEqual(to("{{#with (lookup m team)}}{{mail}}{{/with}}", { m: { a: { mail: "s@x.com" } }, team: "a" }), ["s@x.com"]);
    assert.throws(() => to("{{lookup m team}}", { m: { sales: "s@x.com, e@x.com" }, team: "sales" }), /number of addresses/);
});

test("the PII sample has the card and IBAN when asked", async (t) => {
    t.mock.method(console, "log", () => {});
    const { genPIIEml } = await import("../src/gen.ts");

    for (const [pci, columns] of [[true, 6], [false, 4]] as const) {
        const lines = genPIIEml("a@x.com", "b@x.com", "s", 3, pci).split("\r\n\r\n")[1].trim().split("\n");
        assert.equal(lines.length, 4);
        for (const line of lines) assert.equal(line.split(", ").length, columns, line);
    }
});
