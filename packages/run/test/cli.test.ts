import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";

import { spawn, type StdioOptions } from "node:child_process";
import fs from "node:fs/promises";
import { closeSync, openSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

import * as pty from "@lydell/node-pty";

import { DBLog } from "@/logging/dblog";

const root = path.resolve(import.meta.dirname, "..");
const register = path.join(root, "test/register.ts");

async function waitUntil(what: string | (() => string), check: () => boolean) {
    const end = Date.now() + 10_000;
    while (!check()) {
        if (Date.now() > end) throw new Error(`timed out waiting for ${typeof what === "string" ? what : what()}`);
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
}

/** The real CLIs, with HOME in a temp dir so that nothing touches the user's logs. */
async function setup(t: TestContext, env: Record<string, string> = {}) {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "run-cli-"));
    t.after(() => fs.rm(home, { recursive: true, force: true }));

    const logs = path.join(home, ".local/state/ngm/logs");
    const environment: NodeJS.ProcessEnv = { ...process.env, HOME: home, ...env };
    delete environment.NODE_TEST_CONTEXT;
    const argv = (bin: string, args: string[]) => [
        "--no-warnings",
        "--import",
        register,
        path.join(root, `src/cli/${bin}.ts`),
        ...args,
    ];

    const start = (bin: string, args: string[], stdin: StdioOptions[number] = "ignore") => {
        const child = spawn(process.execPath, argv(bin, args), {
            cwd: home,
            env: environment,
            stdio: [stdin as "ignore", "pipe", "pipe"],
            timeout: 15_000,
            killSignal: "SIGKILL",
        });
        let out = "";
        let err = "";
        child.stdout!.on("data", (d) => (out += d));
        child.stderr!.on("data", (d) => (err += d));
        const done = new Promise<{ code: number | null; out: string; err: string }>((resolve) =>
            child.on("close", (code) => resolve({ code, out, err }))
        );
        return { child, done, seen: () => out };
    };

    return {
        home,
        logs,
        start,
        run: (...args: string[]) => start("run", args).done,
        cli: (bin: string, ...args: string[]) => start(bin, args).done,
        /** The same in a terminal: `type` sends keys, `until` waits for output. */
        terminal(bin: string, args: string[]) {
            const term = pty.spawn(process.execPath, argv(bin, args), { cwd: home, env: environment, cols: 111 });
            let out = "";
            term.onData((d) => (out += d));
            const code = new Promise<number>((resolve) => term.onExit((e) => resolve(e.exitCode)));
            t.after(() => {
                try {
                    term.kill("SIGKILL");
                } catch {
                    // Already gone.
                }
            });
            const until = (what: string) =>
                waitUntil(() => `${JSON.stringify(what)} in ${JSON.stringify(out)}`, () => out.includes(what));
            return { term, code, until, type: (s: string) => term.write(s), out: () => out };
        },
        rows() {
            const db = new DBLog(logs);
            const rows = db.getLogs();
            db.close();
            return rows;
        },
        log: (name: string) => fs.readFile(path.join(logs, name), "utf8"),
    };
}

test("the exit code is the command's", async (t) => {
    const { run, rows, home } = await setup(t);
    await fs.writeFile(path.join(home, "plain.txt"), "");

    const cases: [string[], number][] = [
        [["true"], 0],
        [["false"], 1],
        [["sh", "-c", "exit 42"], 42],
        [["sh", "-c", "kill -9 $$"], 137],
        [["no-such-command-xyz"], 127],
        [["./plain.txt"], 126],
    ];

    await Promise.all(
        cases.map(async ([args, code]) => assert.equal((await run(...args)).code, code, args.join(" ")))
    );
    assert.deepEqual(rows().map((row) => row.rc).sort(), [0, 1, 126, 127, 137, 42].sort());
});

test("wrong use of run itself exits 2 and runs nothing", async (t) => {
    const { run, home } = await setup(t);

    for (const args of [[], ["--nope", "ls"], ["-r", "abc", "ls"], ["-p", "x", "ls"], ["-e", "missing", "ls"], ["-e", home, "ls"]]) {
        const { code, out } = await run(...args);
        assert.equal(code, 2, args.join(" "));
        assert.equal(out, "");
    }
});

test("a command that closes its output before it ends is not cut off", async (t) => {
    const { run } = await setup(t);
    // `echo` does this at the very end, so it was hit only now and then.
    const script = "echo out; exec >&- 2>&-; sleep 0.5; exit 3";
    const { code, out } = await run("sh", "-c", script);
    assert.deepEqual([code, out], [3, "out\r\n"]);
});

/** Every `run ...` line of the README, and what it has to start. */
const README: Record<string, string> = {
    "run -r 2 lsd -l": "lsd -l",
    "run -r 0 -p 1 ls -la": "ls -la",
    "run -r 5 -p 2 ls -la": "ls -la",
    "run --monpath . --monext ts,js,css --monevents create lsd -l": "lsd -l",
    "run --monpath . --monext ts,js,css --monevents all lsd -l": "lsd -l",
    "run --monpath ./src ls -l": "ls -l",
    "run env": "env",
    "run ls -la": "ls -la",
    "run cat package.json": "cat package.json",
    "run bash": "bash",
    "run node somescript.js": "node somescript.js",
    "run -e file.env mysql -uroot -p": "mysql -uroot -p",
};

test("every README example starts its command", { timeout: 60_000 }, async (t) => {
    const text = await fs.readFile(path.join(root, "README.md"), "utf8");
    const examples = [...text.matchAll(/^run (?!--version).+$/gm)].map(([line]) => line);
    assert.deepEqual([...new Set(examples)].sort(), Object.keys(README).sort());

    await Promise.all(
        Object.entries(README).map(async ([example, expected]) => {
            // Stand-ins that only say how they were called.
            const bin = await fs.mkdtemp(path.join(os.tmpdir(), "run-bin-"));
            t.after(() => fs.rm(bin, { recursive: true, force: true }));
            const name = expected.split(" ")[0];
            await fs.writeFile(path.join(bin, name), '#!/bin/sh\necho "<${0##*/} $*>"\n', { mode: 0o755 });

            const { start, home } = await setup(t, { PATH: bin });
            await fs.mkdir(path.join(home, "src"));
            await fs.writeFile(path.join(home, "file.env"), "A=1\n");

            const { child, done, seen } = start("run", example.split(" ").slice(1));
            const wanted = `<${expected}${expected.includes(" ") ? "" : " "}>`;
            let files = 0;
            const touch = setInterval(() => {
                if (example.includes("--monpath")) void fs.writeFile(path.join(home, "src", `${files++}.ts`), "");
            }, 200);

            try {
                await waitUntil(() => `${example}: ${wanted} in ${seen()}`, () => seen().includes(wanted));
            } finally {
                clearInterval(touch);
                child.kill("SIGINT");
                await done;
            }
        })
    );
});

test("options after the command belong to it", async (t) => {
    const { run } = await setup(t);
    assert.equal((await run("echo", "-l", "-r", "5", "--", "x")).out, "-l -r 5 -- x\r\n");
    assert.equal((await run("--", "echo", "-d")).out, "-d\r\n");
});

test("a script given by path runs, and `output` shows its log", async (t) => {
    const { run, rows, cli, home } = await setup(t);
    await fs.writeFile(path.join(home, "my script.sh"), "#!/bin/sh\necho from script\n", { mode: 0o755 });

    assert.match((await run("./my script.sh")).out, /from script/);
    assert.match((await cli("output", String(rows()[0].id))).out, /from script/);
    assert.equal((await cli("output", "999")).code, 1);
    assert.equal((await cli("output", "x")).code, 2);
    assert.equal((await cli("output")).code, 2);
});

test("-r gives every run its own log, and one failure shows", async (t) => {
    const { run, rows, log, home } = await setup(t);
    const script = `n=$(cat n 2>/dev/null || echo 0); echo $((n+1)) > n; echo run $n; [ $n != 1 ] || exit 9`;
    const { code } = await run("-r", "4", "sh", "-c", script);

    assert.equal(code, 9);
    assert.equal(await fs.readFile(path.join(home, "n"), "utf8"), "4\n");
    const texts = await Promise.all(rows().map((row) => log(row.output)));
    assert.deepEqual(texts.map((text) => text.trim()), ["run 3", "run 2", "run 1", "run 0"]);
});

test("parallel runs all execute and are all logged", async (t) => {
    const { run, rows } = await setup(t);
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => run("echo", `n${i}`)));

    for (const [i, { code, out, err }] of results.entries()) {
        assert.deepEqual({ code, out, err }, { code: 0, out: `n${i}\r\n`, err: "" });
    }
    assert.equal(rows().length, 20);
});

test("logs are private", async (t) => {
    const { run, rows, logs } = await setup(t);
    await fs.mkdir(logs, { recursive: true, mode: 0o755 });
    await run("echo", "secret");
    assert.equal((await fs.stat(logs)).mode & 0o777, 0o700);
    assert.equal((await fs.stat(path.join(logs, rows()[0].output))).mode & 0o777, 0o600);
});

test("a log directory that cannot be used is a warning", async (t) => {
    const { run, home } = await setup(t);
    await fs.writeFile(path.join(home, ".local"), "in the way");
    const { code, out, err } = await run("sh", "-c", "echo hi; exit 3");
    assert.deepEqual([code, out], [3, "hi\r\n"]);
    assert.match(err, /cannot create the log directory/);
});

test("a web logger that never answers holds nothing up for long", async (t) => {
    const server = http.createServer(() => {});
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.closeAllConnections());
    t.after(() => server.close());
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const { run, rows } = await setup(t, { NGM_LOG_URL: url });
    const started = run("echo", "hi");
    await new Promise((resolve) => server.once("request", resolve));
    assert.equal(rows().length, 1, "recorded locally before the web logger is asked");
    assert.equal((await started).code, 0);
});

test("piped input reaches the command unchanged", async (t) => {
    const { start, home } = await setup(t);
    // Longer than a terminal line may be, with bytes a terminal would act on.
    const input = `${"x".repeat(10_000)}\nctrl-c \x03 ctrl-d \x04 end`;
    const args = ["sh", "-c", "cat > copy; [ -t 1 ] && echo tty"];

    const socket = start("run", args, "pipe");
    socket.child.stdin!.end(input);
    assert.deepEqual(await socket.done, { code: 0, out: "tty\r\n", err: "" });
    assert.equal(await fs.readFile(path.join(home, "copy"), "utf8"), input);

    await fs.writeFile(path.join(home, "input"), input);
    const fd = openSync(path.join(home, "input"), "r");
    const file = start("run", args, fd);
    closeSync(fd);
    assert.equal((await file.done).code, 0);
    assert.equal(await fs.readFile(path.join(home, "copy"), "utf8"), input);
});

test("run does not take input its command did not read", async (t) => {
    const { home } = await setup(t);
    const command = `"${process.execPath}" --no-warnings --import "${register}" "${root}/src/cli/run.ts"`;
    const script = `printf 'a\\nb\\n' | while read x; do ${command} echo got $x; done
        printf 'skip\\nrest\\n' > f; { read x; ${command} cat; } < f
        printf 'p' | ${command} sh -c 'env | grep -c -e ^SHLVL= -e ^OLDPWD='`;
    const child = spawn("sh", ["-c", script], {
        cwd: home,
        env: { PATH: process.env.PATH, HOME: home },
        stdio: ["ignore", "pipe", "inherit"],
    });
    let out = "";
    for await (const chunk of child.stdout) out += chunk;
    assert.match(out, /^got a\r\ngot b\r\nrest\r\n/);
});

test("output is shown while the command runs, and an interrupted run is logged", async (t) => {
    const { start, rows, log } = await setup(t);
    const { child, done, seen } = start("run", ["-r", "3", "sh", "-c", "echo first; sleep 30"]);
    await waitUntil("the first line", () => seen().includes("first"));

    child.kill("SIGINT");
    assert.equal((await done).code, 130);
    assert.equal(rows().length, 1, "the repeats stop too");
    assert.equal(rows()[0].rc, 130);
    assert.match(await log(rows()[0].output), /first/);
});

test("a reader that goes away stops the command", async (t) => {
    const { start } = await setup(t);
    const { child, done } = start("run", ["yes"]);
    child.stdout!.once("data", () => child.stdout!.destroy());
    assert.equal((await done).code, 141);
});

test("interactive commands work in a terminal", { timeout: 30_000 }, async (t) => {
    const { terminal, rows, log } = await setup(t, { PS1: "$ " });
    const session = terminal("run", ["sh"]);
    session.type("stty size; echo $((40 + 2))\r");
    await session.until("24 111\r\n42\r\n");
    session.type("sleep 30\r");
    await session.until("sleep 30");
    await new Promise((resolve) => setTimeout(resolve, 300));
    session.type("\x03");
    session.type("exit 5\r");
    assert.equal(await session.code, 5);
    assert.match(await log(rows()[0].output), /42/);
});

test("a cursor query is answered by the real terminal", { timeout: 30_000 }, async (t) => {
    const { terminal, rows, log } = await setup(t);
    const script = `process.stdin.setRawMode(true); process.stdin.once('data', (d) => {
        console.log('reply', JSON.stringify(String(d))); process.exit(); }); process.stdout.write('\\x1b[6n')`;
    const session = terminal("run", [process.execPath, "-e", script]);
    await session.until("\x1b[6n");
    session.type("\x1b[7;9R");
    assert.equal(await session.code, 0);
    assert.match(session.out(), /reply "\\u001b\[7;9R"/);
    assert.ok(!(await log(rows()[0].output)).includes("\x1b[6n"));
});

test("a background run leaves the terminal alone", { timeout: 30_000 }, async (t) => {
    const { terminal } = await setup(t);
    const inner = `"${process.execPath}" --no-warnings --import "${register}" "${root}/src/cli/run.ts" echo done`;
    const session = terminal("run", ["bash", "-ic", `${inner} & wait $!; echo code $?`]);
    await session.until("code 0");
    assert.equal(await session.code, 0);
});

test("shell keeps case, survives errors and ends with its input", async (t) => {
    const { start, home } = await setup(t);
    await fs.mkdir(path.join(home, "Sub"));
    const { child, done } = start("shell", [], "pipe");
    child.stdin!.end("cd missing\ncd Sub\npwd\n/bin/echo Hello\nnope\n");
    const { code, out } = await done;
    assert.equal(code, 0);
    for (const text of ["cannot enter missing", `${home}/Sub`, "Hello", "Command Not Found: nope"]) {
        assert.ok(out.includes(text), `${text} in ${out}`);
    }
});

test("shell gives the keyboard to a command and takes it back", { timeout: 30_000 }, async (t) => {
    const { terminal } = await setup(t);
    const session = terminal("shell", []);
    await session.until("> ");
    session.type("cat\r");
    await new Promise((resolve) => setTimeout(resolve, 500));
    session.type("typed\r");
    await session.until("typed\r\ntyped");
    session.type("\x04");
    await new Promise((resolve) => setTimeout(resolve, 500));
    session.type("pwd\r");
    await session.until("run-cli-");
    session.type("\x04");
    assert.equal(await session.code, 0);
});

test("logview shows the right month and whole IDs", async (t) => {
    const { run, cli, logs } = await setup(t);
    await run("true");
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(path.join(logs, "run.db"));
    db.exec("update runlog set id = 123456, dt = '2026-12-15 12:00:00'");
    db.close();
    const { out } = await cli("logview");
    assert.match(out, /2026-12-1/);
    assert.match(out, /123456/);
});

test("monitoring fills in every placeholder and filters directories", { timeout: 30_000 }, async (t) => {
    const { start, home } = await setup(t);
    const watched = path.join(home, "watched");
    await fs.mkdir(watched);
    const { child, done, seen } = start("run", ["--monpath", watched, "--monext", ".ts", "echo", "[%path %size %mtime]"]);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await fs.mkdir(path.join(watched, "dir"));
    await fs.writeFile(path.join(watched, "a$&.ts"), "12345");
    await waitUntil("the event", () => /\[\S+a\$&\.ts 5 \w{3} [^\]]+\]\r\n/.test(seen()));
    assert.ok(!seen().includes("addDir"));
    child.kill("SIGTERM");
    await done;
});

test("the terminal gets its settings back", { timeout: 30_000 }, async (t) => {
    const { terminal } = await setup(t);
    const inner = `"${process.execPath}" --no-warnings --import "${register}" "${root}/src/cli/run.ts" true`;
    const script = `a=$(stty -g); ${inner}; [ "$a" = "$(stty -g)" ] && echo same || echo changed`;
    const term = terminal("run", ["bash", "-c", script]);
    await term.until("same");
    assert.equal(await term.code, 0);
});
