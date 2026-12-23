import assert from "node:assert";
import test from "node:test";

import { classify } from "../src/failure.ts";

const cases: [string, object, string][] = [
    ["connection refused", { code: "ESOCKET", syscall: "connect" }, "server"],
    ["no such host", { code: "EDNS" }, "server"],
    ["wrong password", { code: "EAUTH", responseCode: 535 }, "server"],
    ["login missing", { code: "EENVELOPE", responseCode: 530 }, "server"],
    // A failed STARTTLS carries the server's 5xx, and says nothing about the message.
    ["STARTTLS refused", { code: "ETLS", responseCode: 500 }, "server"],
    ["connection lost", { code: "ECONNECTION" }, "lost"],
    ["timeout", { code: "ETIMEDOUT" }, "lost"],
    ["server is closing", { code: "EENVELOPE", responseCode: 421 }, "lost"],
    ["sender refused", { code: "EENVELOPE", responseCode: 550 }, "permanent"],
    ["message refused", { code: "EMESSAGE", responseCode: 554 }, "permanent"],
    ["message too large", { code: "EMESSAGE" }, "permanent"],
    ["greylisted", { code: "EENVELOPE", responseCode: 451 }, "temporary"],
    ["bad sequence", { code: "EENVELOPE", responseCode: 503 }, "temporary"],
    [
        "one recipient for good, one for now",
        { code: "EENVELOPE", responseCode: 550, rejectedErrors: [{ responseCode: 450 }, { responseCode: 550 }] },
        "temporary",
    ],
    ["anything unknown", {}, "temporary"],
];

for (const [name, err, kind] of cases) {
    test(`${name}: ${kind}`, () => assert.equal(classify(err), kind));
}
