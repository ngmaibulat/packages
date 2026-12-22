#!/usr/bin/env -S node --no-warnings

import { describeError } from "./errors.js";
import { hashPassword } from "./password.js";

// Exit codes: 0 done, 2 could not run.
const input = process.argv[2];

if (input === undefined) {
    console.error("example: bcrypt 'someSecurePassword%^&'");
    process.exitCode = 2;
} else {
    try {
        console.log(await hashPassword(input));
    } catch (err) {
        console.error(describeError(err));
        process.exitCode = 2;
    }
}
