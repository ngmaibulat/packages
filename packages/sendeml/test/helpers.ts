import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import type { TestContext } from "node:test";

import { SMTPServer, type SMTPServerOptions } from "smtp-server";

const root = path.resolve(import.meta.dirname, "..");
const register = path.join(root, "test/register.ts");
const cli = path.join(root, "src/index.ts");

/**
 * Minimal SMTP server. Addresses starting with "bad", senders too, are refused for good, those
 * starting with "tmp" for now, and for "drop" the connection is cut before the
 * message is accepted. A message with "spam" in it is refused after DATA.
 *
 * `perConnection` is how many messages it takes before it hangs up, and `delay`
 * how many milliseconds it takes to accept one.
 */
export async function smtpServer(t: TestContext, { perConnection = Infinity, delay = 0 } = {}) {
    /** Each message as it arrived, dot-stuffing included. */
    const messages: Buffer[] = [];
    /** Every command line, in order. */
    const commands: string[] = [];

    let connections = 0;

    const server = net.createServer((socket) => {
        connections++;
        let taken = 0;
        let inData = false;
        let drop = false;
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
                if (!inData) commands.push(line);

                if (inData) {
                    inData = false;
                    if (drop) {
                        socket.destroy();
                        return;
                    }
                    if (line.includes("spam")) {
                        socket.write("554 spam\r\n");
                        continue;
                    }
                    messages.push(Buffer.from(line + "\r\n", "latin1"));
                    if (delay) {
                        setTimeout(() => socket.write("250 ok\r\n"), delay);
                    } else {
                        socket.write("250 ok\r\n");
                    }
                    if (++taken >= perConnection) {
                        socket.end();
                        return;
                    }
                } else if (/^DATA/i.test(line)) {
                    inData = true;
                    socket.write("354 go\r\n");
                } else if (/^MAIL FROM:<bad/i.test(line)) {
                    socket.write("553 not your address\r\n");
                } else if (/^MAIL FROM:<auth/i.test(line)) {
                    socket.write("530 log in first\r\n");
                } else if (/^RCPT TO:<tmp/i.test(line)) {
                    socket.write("450 try later\r\n");
                } else if (/^RCPT TO:<bad/i.test(line)) {
                    socket.write("550 no such user\r\n");
                } else if (/^RCPT TO:<drop/i.test(line)) {
                    drop = true;
                    socket.write("250 ok\r\n");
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

    return {
        port: (server.address() as net.AddressInfo).port,
        messages,
        commands,
        delivered: () => messages.length,
        connections: () => connections,
    };
}

/** A port that was free a moment ago, so connecting to it is refused. */
export async function closedPort(): Promise<number> {
    const server = net.createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as net.AddressInfo;
    await new Promise((resolve) => server.close(resolve));
    return port;
}

/** Overrides for the child's environment. `undefined` removes a variable. */
export type Env = Record<string, string | undefined>;

/** Run the real CLI in `cwd` against the server on `port`, with `stdin` as its input. */
export function sendeml(
    cwd: string,
    port: number | string,
    args: string[],
    overrides: Env = {},
    stdin?: Buffer | string
) {
    const env: NodeJS.ProcessEnv = {
        ...process.env,
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(port),
        SMTP_USER: "",
        LOG_DIR: path.join(cwd, "log"),
        ...overrides,
    };

    for (const [name, value] of Object.entries(env)) {
        if (value === undefined) {
            delete env[name];
        }
    }

    return new Promise<{ code: number | null; out: string; err: string }>((resolve, reject) => {
        const child = spawn(process.execPath, ["--import", register, cli, ...args], {
            cwd,
            env,
            timeout: 20_000,
        });
        let out = "";
        let err = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        child.stdin.on("error", () => {});
        child.stdin.end(stdin);
        child.on("error", reject);
        child.on("close", (code) => resolve({ code, out, err }));
    });
}

const certs = path.join(import.meta.dirname, "certs");
/** Self-signed, valid for 100 years, for localhost, 127.0.0.1 and 127.0.0.2. */
export const certFile = path.join(certs, "localhost.crt");

/** Not one of the names the CLI treats as this machine, but still offline. */
export const REMOTE = "127.0.0.2";

/** A full SMTP server with STARTTLS or implicit TLS, and a login. */
export async function authServer(t: TestContext, options: SMTPServerOptions = {}) {
    const commands: string[] = [];
    const messages: Buffer[] = [];
    const logins: string[] = [];
    const log = (...args: unknown[]) => void commands.push(args.map((a) => JSON.stringify(a)).join(" "));

    const server = new SMTPServer({
        key: fs.readFileSync(path.join(certs, "localhost.key")),
        cert: fs.readFileSync(certFile),
        authOptional: true,
        // Refusing a login before STARTTLS would hide the mistake under test.
        allowInsecureAuth: true,
        disableReverseLookup: true,
        logger: { level() {}, trace: log, debug: log, info: log, warn: log, error: log, fatal: log } as any,
        onAuth(auth, _session, callback) {
            logins.push(`${auth.username}:${auth.password}`);
            callback(null, { user: auth.username });
        },
        onData(stream, _session, callback) {
            const chunks: Buffer[] = [];
            stream.on("data", (chunk) => chunks.push(chunk));
            stream.on("end", () => {
                messages.push(Buffer.concat(chunks));
                callback();
            });
        },
        ...options,
    });
    server.on("error", () => {});

    await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
    t.after(() => server.close());

    return { port: (server.server.address() as net.AddressInfo).port, messages, logins, commands };
}
