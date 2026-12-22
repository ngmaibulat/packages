import assert from "node:assert/strict";
import { test } from "node:test";

import bcrypt from "bcryptjs";

import { hashPassword } from "../src/password.ts";

test("72 bytes is accepted", async () => {
    const pass = "x".repeat(72);
    assert.equal(await bcrypt.compare(pass, await hashPassword(pass)), true);
});

test("73 bytes is rejected", async () => {
    await assert.rejects(hashPassword("x".repeat(73)), /73 bytes/);
});

test("the limit counts bytes, not characters", async () => {
    // Two bytes each: 36 fit exactly, and 37 are too many.
    await hashPassword("я".repeat(36));
    await assert.rejects(hashPassword("я".repeat(37)), /74 bytes/);
});
