import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { readJson } from "@/readJson";

test("readJson", async (t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "json-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));
    const file = path.join(dir, "user.json");

    await fs.writeFile(file, '{"name":"é","n":1}');
    assert.deepEqual(await readJson<{ name: string }>(file), { name: "é", n: 1 });

    await assert.rejects(readJson(path.join(dir, "none.json")), /none\.json does not exist/);

    await fs.writeFile(file, "{nope");
    await assert.rejects(readJson(file), SyntaxError);
});
