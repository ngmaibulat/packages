import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { apply, parseCommandLine, parsePolicy, sshPort, UsageError, type Io } from "../src/lib";

function io(overrides: Partial<Io> = {}) {
    const commands: string[] = [];
    const value: Io = {
        isRoot: true,
        sshPort: null,
        confirm: async () => true,
        run: async (command) => void commands.push(command.join(" ")),
        log: () => {},
        ...overrides,
    };
    return { commands, value };
}

const ASK = { yes: false, force: false };

test("ports are opened before anything is blocked, and enabling asks nothing", async () => {
    const { commands, value } = io({ sshPort: 22 });
    assert.equal(await apply([22, 443], ASK, value), true);
    assert.deepEqual(commands, [
        "apt-get install -y ufw",
        "ufw allow 22",
        "ufw allow 443",
        "ufw default deny",
        "ufw --force enable",
        "ufw version",
        "ufw status",
    ]);
});

test("nothing runs when it would lock out the SSH session", async () => {
    const { commands, value } = io({ sshPort: 2222 });
    await assert.rejects(apply([22, 443], { yes: true, force: false }, value), /port 2222.*lock yourself out/);
    assert.deepEqual(commands, []);

    assert.equal(await apply([443], { yes: true, force: true }, value), true);
});

test("nothing runs without root, without consent, or with nobody to ask", async () => {
    for (const [overrides, expected] of [
        [{ isRoot: false }, /sudo/],
        [{ confirm: null }, /--yes/],
    ] as const) {
        const { commands, value } = io(overrides);
        await assert.rejects(apply([22], ASK, value), expected);
        assert.deepEqual(commands, []);
    }

    const { commands, value } = io({ confirm: async () => false });
    assert.equal(await apply([22], ASK, value), false);
    assert.deepEqual(commands, []);
});

test("a command that fails stops the rest", async () => {
    const seen: string[] = [];
    const { value } = io({
        run: async (command) => {
            seen.push(command.join(" "));
            if (command[1] === "allow") throw new Error("no");
        },
    });
    await assert.rejects(apply([22], ASK, value), /no/);
    assert.deepEqual(seen, ["apt-get install -y ufw", "ufw allow 22"]);
});

test("policies are checked", () => {
    assert.deepEqual(parsePolicy("[22, 443, 22]"), [22, 443]);
    for (const bad of ["[]", "[22.5]", "[0]", "[65536]", '["22"]', "[null]", "{}", "22", "[22"]) {
        assert.throws(() => parsePolicy(bad), UsageError, bad);
    }
});

test("the command line", () => {
    assert.deepEqual(parseCommandLine(["fw.json", "-y"]), { file: "fw.json", yes: true, force: false });
    assert.equal(parseCommandLine(["--help"]), null);
    for (const bad of [[], ["a", "b"], ["--nope", "a"]]) {
        assert.throws(() => parseCommandLine(bad), UsageError);
    }
});

test("the SSH session is found through sudo", (t) => {
    const proc = fs.mkdtempSync(path.join(os.tmpdir(), "ctl-ufw-"));
    t.after(() => fs.rmSync(proc, { recursive: true, force: true }));
    const add = (pid: number, parent: number, environ: string) => {
        fs.mkdirSync(path.join(proc, String(pid)));
        fs.writeFileSync(path.join(proc, `${pid}/status`), `Name:\tx\nPPid:\t${parent}\n`);
        fs.writeFileSync(path.join(proc, `${pid}/environ`), environ);
    };
    add(30, 20, "PATH=/bin\0"); // this process
    add(20, 10, "PATH=/bin\0"); // sudo
    add(10, 1, "A=b\0SSH_CONNECTION=10.0.0.1 5000 10.0.0.2 2222\0"); // the login shell
    add(5, 1, "A=b\0");

    assert.equal(sshPort({}, 30, proc), 2222);
    assert.equal(sshPort({}, 5, proc), null);
    assert.equal(sshPort({ SSH_CONNECTION: "::1 1 ::1 22" }, 5, proc), 22);
});

test("the real command refuses a bad policy with exit code 2", () => {
    const root = path.resolve(import.meta.dirname, "..");
    const run = (...args: string[]) =>
        spawnSync(
            process.execPath,
            ["--import", path.join(root, "test/register.ts"), path.join(root, "src/ufw.ts"), ...args],
            // No PATH: whatever goes wrong, no apt or ufw can be found.
            { cwd: root, encoding: "utf8", env: { PATH: "" }, shell: false }
        );

    const missing = run("no-such.json");
    assert.equal(missing.status, 2, missing.stderr);
    assert.match(missing.stderr, /Cannot read no-such\.json: ENOENT/);
    assert.equal(run("--help").status, 0);
});
