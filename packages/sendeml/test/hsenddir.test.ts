import assert from "node:assert";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import { closedPort, sendeml, smtpServer } from "./helpers.ts";

/** Temp dir with queue/ and moved/, one queue file per recipient. */
async function setup(t: TestContext, users: string[]) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sendeml-hq-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));

    await fs.mkdir(path.join(dir, "queue"));
    await fs.mkdir(path.join(dir, "moved"));

    for (const [i, user] of users.entries()) {
        const head = Buffer.from(
            JSON.stringify({
                queue_time: 1700000000000,
                rcpt_to: [{ user, host: "example.com" }],
                mail_from: { user: "from", host: "example.com" },
            })
        );
        const len = Buffer.alloc(4);
        len.writeUInt32BE(head.length);

        const eml = Buffer.from("Subject: t\r\n\r\nhi\r\n");
        const name = `1700000000000_1700000000000_0_1_${user}_${i}_host`;
        await fs.writeFile(path.join(dir, "queue", name), Buffer.concat([len, head, eml]));
    }

    /** The recipients whose files are in `sub`. */
    const ls = async (sub: string) =>
        (await fs.readdir(path.join(dir, sub))).map((f) => f.split("_")[4]).sort();

    return { dir, ls };
}

async function hsenddir(dir: string, port: number, moveDest: string) {
    const res = await sendeml(dir, port, ["hsenddir", "-d", "queue", "-m", moveDest]);
    return { code: res.code, out: res.out + res.err };
}

test("hsenddir keeps the message queued when the server is down", async (t) => {
    const { dir, ls } = await setup(t, ["ann"]);
    const { code, out } = await hsenddir(dir, await closedPort(), "moved");

    assert.deepEqual(await ls("queue"), ["ann"], out);
    assert.deepEqual(await ls("moved"), []);
    assert.equal(code, 1);
    assert.doesNotMatch(out, /Sent:/);
});

test("hsenddir moves only the messages that were accepted", async (t) => {
    const server = await smtpServer(t);
    const { dir, ls } = await setup(t, ["ann", "bad", "cat"]);
    const { code, out } = await hsenddir(dir, server.port, "moved");

    assert.deepEqual(await ls("queue"), ["bad"], out);
    assert.deepEqual(await ls("moved"), ["ann", "cat"]);
    assert.equal(code, 1);
});

test("hsenddir keeps a message when the connection is lost while sending it", async (t) => {
    const server = await smtpServer(t);
    const { dir, ls } = await setup(t, ["ann", "drop"]);
    const { code } = await hsenddir(dir, server.port, "moved");

    assert.equal(code, 1);
    assert.deepEqual(await ls("queue"), ["drop"]);
    assert.deepEqual(await ls("moved"), ["ann"]);
});

test("hsenddir refuses to move into the queue itself", async (t) => {
    const server = await smtpServer(t);
    const { dir, ls } = await setup(t, ["ann"]);
    const { code } = await hsenddir(dir, server.port, "./moved/../queue");

    assert.equal(code, 2);
    assert.equal(server.delivered(), 0);
    assert.deepEqual(await ls("queue"), ["ann"]);
});

test("hsenddir exits 0 when everything was sent", async (t) => {
    const server = await smtpServer(t);
    const { dir, ls } = await setup(t, ["ann"]);
    const { code, out } = await hsenddir(dir, server.port, "moved");

    assert.equal(code, 0, out);
    assert.deepEqual(await ls("moved"), ["ann"]);
});

test("hsenddir sends nothing when the move dir is missing", async (t) => {
    const server = await smtpServer(t);
    const { dir, ls } = await setup(t, ["ann"]);
    const { code } = await hsenddir(dir, server.port, "nowhere");

    assert.equal(code, 2);
    assert.equal(server.delivered(), 0);
    assert.deepEqual(await ls("queue"), ["ann"]);
});

test("hsenddir stops when a sent message cannot be moved", async (t) => {
    const server = await smtpServer(t, { delay: 1000 });
    const { dir, ls } = await setup(t, ["ann", "cat"]);

    // The move dir disappears while the message is sent. This works for root too, unlike chmod.
    const running = hsenddir(dir, server.port, "moved");
    while (!server.commands.includes("DATA")) await new Promise((resolve) => setTimeout(resolve, 10));
    await fs.rm(path.join(dir, "moved"), { recursive: true });

    const { code, out } = await running;

    assert.equal(code, 1);
    assert.match(out, /could not move/);
    assert.equal(server.delivered(), 1);
    assert.deepEqual(await ls("queue"), ["ann", "cat"]);
});
