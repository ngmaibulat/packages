#!/usr/bin/env -S node --no-warnings

import bcrypt from "bcryptjs";

import { describeError } from "./errors.js";

// Exit codes: 0 match, 1 no match, 2 could not run.
const [clear, hash] = process.argv.slice(2);

if (clear === undefined || hash === undefined) {
    const samplePass = "P@ssw0rd";
    const sampleHash = "$2a$10$07okrFScBYiAXXpaMLyq/uvExcWXOw4B.rxaY0MtOWl6Rtl1IPsbW";
    console.error(`example: bcrypt-compare '${samplePass}' '${sampleHash}' `);
    process.exitCode = 2;
} else {
    try {
        if (await bcrypt.compare(clear, hash)) {
            console.log("Hash match!");
        } else {
            console.error("Hash did not match!");
            process.exitCode = 1;
        }
    } catch (err) {
        console.error(describeError(err));
        process.exitCode = 2;
    }
}
