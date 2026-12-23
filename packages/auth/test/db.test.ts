import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { rootCertificates } from "node:tls";

import { connectionOptions, parseConfig } from "../src/db.ts";
import { ConfigError } from "../src/errors.ts";

const dir = mkdtempSync(path.join(tmpdir(), "auth-tls-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const pem = rootCertificates[0]!;
const caFile = path.join(dir, "ca.pem");
writeFileSync(caFile, pem);
const notCa = path.join(dir, "not-a-cert.pem");
writeFileSync(notCa, "not a cert");

const base = { AUTH_DB_HOST: "db.example", AUTH_DB_USER: "u", AUTH_DB_NAME: "n" };

const ssl = (env: Record<string, string>) =>
    connectionOptions(parseConfig({ ...base, ...env })).ssl;

test("TLS is off unless asked for, and then no ssl option is passed", () => {
    for (const env of [{}, { AUTH_DB_TLS: "" }, { AUTH_DB_TLS: "off" }]) {
        const options = connectionOptions(parseConfig({ ...base, ...env }));
        assert.equal("ssl" in options, false);
    }
});

test("verify checks the certificate and the host name", () => {
    assert.deepEqual(ssl({ AUTH_DB_TLS: "verify" }), {
        rejectUnauthorized: true,
        verifyIdentity: true,
    });
    assert.deepEqual(ssl({ AUTH_DB_TLS: "verify", AUTH_DB_TLS_CA: caFile }), {
        ca: pem,
        rejectUnauthorized: true,
        verifyIdentity: true,
    });
});

test("verify-ca checks the certificate only, and allows an IP address", () => {
    const env = { AUTH_DB_TLS: "verify-ca", AUTH_DB_TLS_CA: caFile, AUTH_DB_HOST: "127.0.0.1" };
    assert.deepEqual(ssl(env), { ca: pem, rejectUnauthorized: true, verifyIdentity: false });
});

test("a relative CA path starts at the working directory", () => {
    const relative = path.relative(process.cwd(), caFile);
    assert.equal(parseConfig({ ...base, AUTH_DB_TLS: "verify", AUTH_DB_TLS_CA: relative }).tls.ca, pem);
});

const rejected: [string, Record<string, string>, RegExp][] = [
    ["an unknown mode", { AUTH_DB_TLS: "verfy" }, /AUTH_DB_TLS.*verfy/],
    ["a mode in capitals", { AUTH_DB_TLS: "OFF" }, /AUTH_DB_TLS.*OFF/],
    ["a CA without a mode", { AUTH_DB_TLS_CA: caFile }, /AUTH_DB_TLS_CA.*off/],
    ["a CA with mode off", { AUTH_DB_TLS: "off", AUTH_DB_TLS_CA: caFile }, /AUTH_DB_TLS_CA.*off/],
    ["verify-ca without a CA", { AUTH_DB_TLS: "verify-ca" }, /AUTH_DB_TLS_CA/],
    // mysql2 would compare the certificate with "localhost" instead.
    ["verify with IPv4", { AUTH_DB_TLS: "verify", AUTH_DB_HOST: "127.0.0.1" }, /verify-ca/],
    ["verify with IPv6", { AUTH_DB_TLS: "verify", AUTH_DB_HOST: "::1" }, /verify-ca/],
    ["a missing CA file", { AUTH_DB_TLS: "verify", AUTH_DB_TLS_CA: "/no/such.pem" }, /\/no\/such\.pem/],
    ["a CA file with no certificate", { AUTH_DB_TLS: "verify", AUTH_DB_TLS_CA: notCa }, /not-a-cert\.pem/],
];

for (const [name, env, message] of rejected) {
    test(`rejects ${name}`, () => {
        assert.throws(
            () => parseConfig({ ...base, ...env }),
            (err) => err instanceof ConfigError && message.test(err.message)
        );
    });
}
