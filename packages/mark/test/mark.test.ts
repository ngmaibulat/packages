import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";

import { render } from "@/lib";
import packageJson from "$/package.json" with { type: "json" };

const root = path.resolve(import.meta.dirname, "..");

function mark(args: string[], input = "") {
    return spawnSync(
        process.execPath,
        ["--no-warnings", "--import", "./test/register.ts", "src/index.ts", ...args],
        { cwd: root, encoding: "utf8", input }
    );
}

test("render returns the text without printing or exiting", () => {
    assert.match(render("# Title\n\n- item"), /Title[^]*item/);
});

test("a file can be named with and without -f, or come from stdin", () => {
    const named = mark(["sample.md"]);
    assert.equal(named.status, 0, named.stderr);
    assert.equal(mark(["-f", "sample.md"]).stdout, named.stdout);
    assert.match(mark([], "# Piped").stdout, /Piped/);
});

test("--version is the package's, and a missing file exits 1", () => {
    assert.equal(mark(["--version"]).stdout.trim(), packageJson.version);
    const missing = mark(["no-such.md"]);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /File not found: no-such\.md/);
});
