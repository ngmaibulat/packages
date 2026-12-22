import assert from "node:assert";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const register = path.join(root, "test/register.ts");
const cli = path.join(root, "src/index.ts");

/** Minimal SMTP server. Recipients starting with "bad" are rejected. */
async function smtpServer(t: TestContext) {
    let delivered = 0;

    const server = net.createServer((socket) => {
        let inData = false;
        let buf = "";

        socket.on("error", () => {});
        socket.write("220 test\r\n");
        socket.on("data", (chunk) => {
            buf += chunk.toString("latin1");

            while (true) {
                const end = inData ? "\r\n.\r\n" : "\r\n";
                const at = buf.indexOf(end);

                if (at < 0) return;

                const line = buf.slice(0, at);
                buf = buf.slice(at + end.length);

                if (inData) {
                    inData = false;
                    delivered++;
                    socket.write("250 ok\r\n");
                } else if (/^DATA/i.test(line)) {
                    inData = true;
                    socket.write("354 go\r\n");
                } else if (/^RCPT TO:<bad/i.test(line)) {
                    socket.write("550 no such user\r\n");
                } else if (/^QUIT/i.test(line)) {
                    socket.end("221 bye\r\n");
                } else {
                    socket.write("250 ok\r\n");
                }
            }
        });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.close());

    return { port: (server.address() as net.AddressInfo).port, delivered: () => delivered };
}

/** A port that was free a moment ago, so connecting to it is refused. */
async function closedPort(): Promise<number> {
    const server = net.createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as net.AddressInfo;
    await new Promise((resolve) => server.close(resolve));
    return port;
}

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

function hsenddir(dir: string, port: number, moveDest: string) {
    const args = ["--import", register, cli, "hsenddir", "-d", "queue", "-m", moveDest];
    const env = {
        ...process.env,
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(port),
        SMTP_USER: "",
        LOG_DIR: path.join(dir, "log"),
    };

    return new Promise<{ code: number | null; out: string }>((resolve, reject) => {
        const child = spawn(process.execPath, args, { cwd: dir, env, timeout: 20_000 });
        let out = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (out += d));
        child.on("error", reject);
        child.on("close", (code) => resolve({ code, out }));
    });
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

    assert.equal(code, 1);
    assert.equal(server.delivered(), 0);
    assert.deepEqual(await ls("queue"), ["ann"]);
});

test("hsenddir stops when a sent message cannot be moved", async (t) => {
    const server = await smtpServer(t);
    const { dir, ls } = await setup(t, ["ann", "cat"]);

    // rename(file -> existing directory) fails, for root too, unlike chmod.
    const [first] = (await fs.readdir(path.join(dir, "queue"))).sort();
    await fs.mkdir(path.join(dir, "moved", first));

    const { code, out } = await hsenddir(dir, server.port, "moved");

    assert.equal(code, 1);
    assert.match(out, /could not move/);
    assert.equal(server.delivered(), 1);
    assert.deepEqual(await ls("queue"), ["ann", "cat"]);
});
