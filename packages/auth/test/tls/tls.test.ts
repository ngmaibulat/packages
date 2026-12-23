/**
 * TLS against real servers: `pnpm run test:tls`.
 *
 * Needs `docker` and `openssl`. It starts its own containers on random local
 * ports and removes them afterwards.
 */

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

import { runBin } from "../helpers.ts";

const MYSQL = "docker.io/library/mysql:8.4";
const MARIADB = "docker.io/library/mariadb:12.3";

const exec = promisify(execFile);
const containers: string[] = [];
let dir = "";

const file = (name: string) => path.join(dir, name);
const openssl = (...args: string[]) => exec("openssl", args, { cwd: dir });

async function docker(...args: string[]): Promise<string> {
    return (await exec("docker", args)).stdout.trim();
}

async function makeCa(name: string) {
    await openssl(
        "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2",
        "-subj", `/CN=${name}`, "-keyout", `${name}.key`, "-out", `${name}.pem`
    );
}

async function makeCert(name: string, host: string) {
    await openssl(
        "req", "-newkey", "rsa:2048", "-nodes",
        "-subj", `/CN=${host}`, "-keyout", `${name}.key`, "-out", `${name}.csr`
    );
    await writeFile(file(`${name}.ext`), `subjectAltName=DNS:${host}\n`);
    await openssl(
        "x509", "-req", "-days", "2", "-in", `${name}.csr`, "-CA", "ca.pem", "-CAkey", "ca.key",
        "-CAcreateserial", "-extfile", `${name}.ext`, "-out", `${name}.pem`
    );
    // The server runs as another user, and docker cp keeps the mode.
    await chmod(file(`${name}.key`), 0o644);
    await chmod(file(`${name}.pem`), 0o644);
}

interface Server {
    id: string;
    env: Record<string, string>;
}

/**
 * Start a server and wait for it, without logging in as the test account. MySQL
 * remembers an account after one TLS login and then accepts it without TLS,
 * which would make the "off" case pass or fail by accident.
 */
async function start(image: string, options: string[] = [], cert?: string): Promise<Server> {
    const id = await docker(
        "create", "-p", "127.0.0.1::3306",
        "-e", "MYSQL_ROOT_PASSWORD=rootpw", "-e", "MYSQL_DATABASE=userdb",
        "-e", "MYSQL_USER=admin", "-e", "MYSQL_PASSWORD=pw",
        image, ...options
    );
    containers.push(id);

    // Copied, not mounted: SELinux hides a bind mount from the container.
    if (cert) {
        await docker("cp", file(`${cert}.pem`), `${id}:/server.pem`);
        await docker("cp", file(`${cert}.key`), `${id}:/server.key`);
    }
    await docker("start", id);

    // Over TCP, because the temporary server used for setup has no network.
    const admin = image === MYSQL ? "mysqladmin" : "mariadb-admin";
    const deadline = Date.now() + 120_000;
    for (;;) {
        try {
            const plain = image === MARIADB ? ["--skip-ssl"] : [];
            await docker("exec", id, admin, "ping", "-h127.0.0.1", "-uroot", "-prootpw", ...plain);
            break;
        } catch (err) {
            if (Date.now() > deadline) throw err;
            await sleep(1_000);
        }
    }

    const port = (await docker("port", id, "3306/tcp")).split("\n")[0]!.split(":").at(-1)!;
    const env = {
        AUTH_DB_HOST: "localhost",
        AUTH_DB_PORT: port,
        AUTH_DB_USER: "admin",
        AUTH_DB_PASS: "pw",
        AUTH_DB_NAME: "userdb",
    };
    return { id, env };
}

async function ping(server: Server, tls: Record<string, string>, code: number): Promise<string> {
    const res = await runBin("auth", ["ping"], { ...server.env, ...tls });
    assert.equal(res.timedOut, false, "hung");
    assert.equal(res.code, code, res.stdout + res.stderr);
    return res.stderr;
}

const verify = (ca: string) => ({ AUTH_DB_TLS: "verify", AUTH_DB_TLS_CA: file(ca) });

before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "auth-tls-"));
    await makeCa("ca");
    await makeCa("other-ca");
    await makeCert("localhost", "localhost");
    await makeCert("example", "db.example");
});

after(async () => {
    if (containers.length) await docker("rm", "-f", "-v", ...containers);
    if (dir) await rm(dir, { recursive: true, force: true });
});

// Each test has a server of its own, and starting one is most of the time.
describe("TLS", { concurrency: true }, () => {
    test("stock MySQL 8.4", async (t) => {
        const server = await start(MYSQL);
        await docker("cp", `${server.id}:/var/lib/mysql/ca.pem`, file("mysql-ca.pem"));

        // Must stay first: see start().
        await t.test("off: refused, and told to use TLS", async () => {
            assert.match(await ping(server, {}, 2), /only log in over TLS: set AUTH_DB_TLS/);
        });

        await t.test("verify: its own certificate names no host", async () => {
            assert.match(await ping(server, verify("mysql-ca.pem"), 2), /does not match.*host name/i);
        });

        await t.test("verify-ca: logs in, by name and by IP address", async () => {
            const tls = { ...verify("mysql-ca.pem"), AUTH_DB_TLS: "verify-ca" };
            await ping(server, tls, 0);
            await ping(server, { ...tls, AUTH_DB_HOST: "127.0.0.1" }, 0);
        });
    });

    const withCert = ["--ssl-cert=/server.pem", "--ssl-key=/server.key"];

    test("MariaDB with a certificate for localhost", async (t) => {
        const server = await start(MARIADB, withCert, "localhost");

        await t.test("verify: accepted", async () => {
            await ping(server, verify("ca.pem"), 0);
        });

        await t.test("an unknown CA is refused in both modes", async () => {
            for (const mode of ["verify", "verify-ca"]) {
                const stderr = await ping(server, { ...verify("other-ca.pem"), AUTH_DB_TLS: mode }, 2);
                assert.match(stderr, /check AUTH_DB_TLS_CA/);
            }
        });

        await t.test("without a CA file, only public authorities are trusted", async () => {
            assert.match(await ping(server, { AUTH_DB_TLS: "verify" }, 2), /check AUTH_DB_TLS_CA/);
        });
    });

    test("MariaDB with a certificate for another host", async () => {
        const server = await start(MARIADB, withCert, "example");

        assert.match(await ping(server, verify("ca.pem"), 2), /db\.example/);
    });

    test("a server without TLS is refused, never used unencrypted", async () => {
        const server = await start(MARIADB, ["--skip-ssl"]);

        // The same login works without TLS, so only the setting can refuse it.
        await ping(server, {}, 0);
        assert.match(await ping(server, verify("ca.pem"), 2), /TLS turned off/);
    });
});
