import test from "node:test";
import assert from "node:assert/strict";

import { runVT } from "@/librun";

test("repeated runs leave nothing behind on stdout", async () => {
    const options = { live: true };
    await runVT("true", [], null, options);
    const before = process.stdout.listenerCount("error");

    for (let i = 0; i < 5; i++) await runVT("true", [], null, options);

    // Each listener would keep the output of its run in memory.
    assert.equal(process.stdout.listenerCount("error"), before);
});
