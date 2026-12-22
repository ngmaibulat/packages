import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { clean } from "@/clean";
import { clone, isRepoName, MARKER, REPOS } from "@/clone";
import { CliError } from "@/errors";

// `clone` itself is not exercised here: it shells out to `git clone` over the
// network, and root `pnpm run test` is hermetic. Only the parts that decide
// what it would do are covered.

test("every repo declares the directory git clone would create", () => {
    for (const [name, repo] of Object.entries(REPOS)) {
        assert.equal(
            repo.dir,
            repo.url.split("/").pop(),
            `${name} names a directory git clone would not create`
        );
    }
});

test("isRepoName accepts the known targets and nothing else", () => {
    assert.ok(isRepoName("ui"));
    assert.ok(isRepoName("scalar"));
    assert.ok(!isRepoName("nonsense"));
    assert.ok(!isRepoName("toString"));
});

test("clone rejects an unknown target without running git", () => {
    assert.throws(() => clone("nonsense"), (err: unknown) => {
        assert.ok(err instanceof CliError);
        assert.equal(err.code, 1);
        assert.match(err.message, /unknown target/);
        return true;
    });
});

test("clean removes what get cloned and leaves everything else", async (t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mk-swagger-ui-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));

    for (const repo of Object.values(REPOS)) {
        await fs.mkdir(path.join(dir, repo.dir, ".git"), { recursive: true });
    }
    await fs.writeFile(path.join(dir, "scalar", MARKER), "");

    const mine = ["swagger-codegen", "swagger-editor", "swagger-ui"];
    const result = await clean(dir);
    assert.deepEqual(result.removed, ["scalar"]);
    assert.deepEqual(result.skipped.sort(), mine);
    assert.deepEqual((await fs.readdir(dir)).sort(), mine);

    await fs.mkdir(path.join(dir, "keep-me"));
    assert.deepEqual((await clean(dir, true)).removed.sort(), mine);
    assert.deepEqual(await fs.readdir(dir), ["keep-me"]);
});

test("clone marks what it creates", async (t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mk-swagger-ui-"));
    const before = { cwd: process.cwd(), PATH: process.env.PATH };
    t.after(async () => {
        process.chdir(before.cwd);
        process.env.PATH = before.PATH;
        await fs.rm(dir, { recursive: true, force: true });
    });

    // A stand-in for git, so that nothing is fetched.
    await fs.mkdir(path.join(dir, "bin"));
    await fs.writeFile(path.join(dir, "bin/git"), "#!/bin/sh\nmkdir -p scalar/.git\n", { mode: 0o755 });
    process.env.PATH = `${dir}/bin:${before.PATH}`;
    process.chdir(dir);

    clone("scalar");
    assert.deepEqual(await clean(dir), { removed: ["scalar"], skipped: [] });
});

test("clean is quiet when there is nothing to remove", async (t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mk-swagger-ui-"));
    t.after(() => fs.rm(dir, { recursive: true, force: true }));

    assert.deepEqual(await clean(dir), { removed: [], skipped: [] });
});
