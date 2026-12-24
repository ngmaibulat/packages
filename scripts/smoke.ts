// Run every published command once, for real, against the built dist/.
//
// The unit suites import src/, so a command can pass all of them and still fail
// to start - auth@0.0.10 shipped exactly that way. This runs the files named in
// each package's `bin` map, and checks that they start, that they report the
// right version, and that they can fail: a command that exits 0 on an error is
// the other bug that kept getting through.
//
//   pnpm smoke               every command
//   pnpm smoke run http      only these packages (directory name)
//
// SMOKE_ROOT names a folder with the packages installed in its node_modules, to
// run those instead of the workspace's. scripts/packed.ts uses it.
//
// A command with no entry in CASES fails the script, so a new one cannot be
// added without deciding how to check it.

import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { isPublishable, readPackages, type Pkg } from './workspace.ts';

type Case = {
    args: string[];
    /** Expected exit code. 'fail' is any ordinary non-zero exit. */
    code: number | 'fail';
    /** Must appear in stdout or stderr. '%version' is the package's version. */
    prints?: string;
    /** Must appear in neither. */
    never?: string;
    stdin?: string;
    env?: Record<string, string>;
};

/** Changes the machine it runs on, so it is only parsed, never started. */
type Never = { neverRun: string };

const TIME_LIMIT_MS = 20_000;

const work = mkdtempSync(join(tmpdir(), 'smoke-'));
const home = join(work, 'home');
mkdirSync(home);

function file(name: string, content: string): string
{
    const path = join(work, name);
    writeFileSync(path, content);
    return path;
}

const markdown = file('doc.md', '# Heading\n');
const ansi = file('ansi.log', '\u001b[31mred\u001b[0m\n');
const spec = file('api.yaml', 'openapi: 3.0.0\ninfo: {title: Smoke, version: "1"}\npaths: {}\n');
const passing = file('passing.test.mjs', "import test from 'node:test';\ntest('ok', () => {});\n");
const failing = file('failing.test.mjs', "import test from 'node:test';\ntest('no', () => { throw new Error('no'); });\n");
const missing = join(work, 'missing');
const emlTemplate = file('mail.txt', 'From: a@example.com\nTo: {{email}}\n\nHello\n');
const emlRows = file('rows.json', '[{"email": "b@example.com"}]');
const emlOut = join(work, 'eml');
const testOut = join(work, 'test-eml');
const emptyDir = join(work, 'empty');
mkdirSync(emlOut);
mkdirSync(testOut);
mkdirSync(emptyDir);

// Port 1 is never listening, so these reach the network code without a network.
const closedDb = {
    AUTH_DB_HOST: '127.0.0.1',
    AUTH_DB_PORT: '1',
    AUTH_DB_USER: 'u',
    AUTH_DB_PASS: 'p',
    AUTH_DB_NAME: 'n',
};
const closedUrl = 'http://127.0.0.1:1/';
const version: Case = { args: ['--version'], code: 0, prints: '%version' };

const httpShortcut: Case[] = [version, { args: [closedUrl], code: 'fail' }];

const CASES: Record<string, Case[] | Never> = {
    'auth/auth': [
        { args: ['help'], code: 0 },
        { args: ['ping'], code: 2, env: closedDb },
    ],
    'auth/bcrypt': [
        { args: ['secret'], code: 0, prints: '$2' },
        { args: [], code: 2 },
    ],
    'auth/bcrypt-compare': [
        { args: ['secret', 'not-a-hash'], code: 'fail' },
        { args: [], code: 2 },
    ],

    'create-tsreact/create-tsreact': [
        version,
        { args: ['--no-such-option'], code: 'fail' },
    ],

    'ctl-ufw/ctl-ufw': { neverRun: 'configures the firewall' },

    'fs/fs': [
        version,
        { args: ['ls', '-d', work], code: 0, prints: 'doc.md' },
        { args: ['no-such-command'], code: 'fail' },
    ],

    'funtest/funtest': [
        { args: ['passing.test.mjs'], code: 0 },
        { args: [passing], code: 0 },
        { args: [failing], code: 'fail' },
    ],

    'http/httpc': [
        ...httpShortcut,
        { args: ['http://me:hunter2@example.com', '--offline'], code: 0, prints: 'Basic ***', never: 'hunter2' },
    ],
    'http/get': httpShortcut,
    'http/post': httpShortcut,
    'http/put': httpShortcut,
    'http/delete': httpShortcut,
    'http/options': httpShortcut,
    'http/query': httpShortcut,

    'installer/i-ubuntu-mysql': { neverRun: 'installs and reconfigures MySQL' },
    'installer/i-ubuntu-vim': { neverRun: 'installs packages' },
    'installer/c-vim': { neverRun: 'replaces the vim configuration' },
    // No way to fail: it takes no input.
    'installer/gen-pw': [{ args: [], code: 0 }],

    'mark/mark': [
        version,
        { args: [markdown], code: 0, prints: 'Heading' },
        { args: ['-f', markdown], code: 0, prints: 'Heading' },
        { args: ['-f', missing], code: 'fail' },
    ],

    'mk-swagger-ui/mk-swagger-ui': [
        version,
        { args: [spec, '-o', join(work, 'site')], code: 0, prints: 'Smoke' },
        { args: [spec, '-o', join(work, 'site2'), '--serve', '99999'], code: 'fail' },
        { args: [missing], code: 'fail' },
    ],

    'naser/naser': [
        { args: [ansi], code: 0, prints: 'red</span>' },
        { args: [missing], code: 'fail' },
    ],

    'run/run': [
        version,
        { args: [], code: 'fail' },
        { args: ['echo', '-l'], code: 0, prints: '-l' },
        { args: ['sh', '-c', 'exit 3'], code: 3 },
        { args: ['no-such-command'], code: 127 },
    ],
    'run/logview': [{ args: [], code: 0, prints: 'Log Directory' }],
    'run/output': [{ args: ['999999'], code: 'fail' }],
    'run/shell': [{ args: [], code: 0, stdin: 'pwd\nexit\n' }],

    'sendeml/sendeml': [
        version,
        { args: ['ls', '-d', missing], code: 'fail' },
        { args: ['send', '-f', missing, '-s', 'a@example.com', '-r', 'b@example.com'], code: 2, prints: 'File not found' },
        { args: ['send', '-f', missing, '-s', 'a@example.com'], code: 2, prints: '--headerRcpt' },
        { args: ['ping'], code: 2, prints: 'SMTP_TLS', env: { SMTP_TLS: 'maybe' } },
        { args: ['send', '-f', '-', '-s', 'a@example.com', '-r', 'b@example.com'], code: 2, prints: 'empty', stdin: '' },
        { args: ['ping', '--profile', 'x'], code: 2, prints: 'Cannot read the profiles' },
        { args: ['gen', '-t', emlTemplate, '-j', emlRows, '-o', emlOut], code: 0, prints: '1 written' },
        { args: ['gen-test', '--eicar', '--gtube', '-o', testOut], code: 0, prints: '2 written' },
        { args: ['gen-test', '--phishtank', '-o', emptyDir], code: 2, prints: 'PHISHTANK_APP_KEY', env: { PHISHTANK_APP_KEY: '' } },
        { args: ['gen', '-t', emlTemplate, '--sqlite', missing, '--query', 'SELECT 1', '-o', emptyDir], code: 2, prints: 'Cannot read the data' },
    ],

    // Runs until stopped, so the case that ends by itself is the broken one.
    'watch-dir-count/wdc': [{ args: [], code: 2, prints: 'INTERVAL', env: { INTERVAL: 'abc' } }],
};


type Result = { code: number | null; output: string; timedOut: boolean };

function start(path: string, item: Case): Promise<Result>
{
    return new Promise((resolve, reject) => {
        // Executed directly rather than through `node`, so the shebang and the
        // exec bit are part of what is checked.
        const child = spawn(path, item.args, {
            cwd: work,
            env: { PATH: process.env.PATH, HOME: home, ...item.env },
            stdio: [item.stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
        });

        let output = '';
        let timedOut = false;

        child.stdout!.on('data', (data) => { output += data; });
        child.stderr!.on('data', (data) => { output += data; });
        child.stdin?.on('error', () => {});
        child.stdin?.end(item.stdin);

        const timer = setTimeout(() => {
            timedOut = true;
            child.kill('SIGKILL');
        }, TIME_LIMIT_MS);

        child.on('error', (error) => { clearTimeout(timer); reject(error); });
        child.on('close', (code) => { clearTimeout(timer); resolve({ code, output, timedOut }); });
    });
}

function check(pkg: Pkg, item: Case, result: Result): string | null
{
    if (result.timedOut) return `did not finish in ${TIME_LIMIT_MS / 1000}s`;
    if (result.code === null) return 'was killed by a signal';

    if (item.code === 'fail' ? result.code === 0 : result.code !== item.code) {
        return `exited ${result.code}, expected ${item.code === 'fail' ? 'non-zero' : item.code}`;
    }

    // Node's own report of an uncaught error. The exit code is non-zero then
    // too, so without this a crash at startup passes for a handled failure.
    if (/^Node\.js v\d+/m.test(result.output)) return 'crashed with an uncaught error';

    const prints = item.prints?.replace('%version', pkg.version!);
    if (prints && !result.output.includes(prints)) return `did not print "${prints}"`;
    if (item.never && result.output.includes(item.never)) return `printed "${item.never}"`;

    return null;
}


const installed = process.env.SMOKE_ROOT;
const only = process.argv.slice(2);
const packages = readPackages().filter(isPublishable);
const unknown = only.filter((name) => !packages.some((p) => basename(p.dir) === name));

if (unknown.length) {
    console.error(`no such package: ${unknown.join(', ')}`);
    process.exit(2);
}

const problems: string[] = [];
const jobs: (() => Promise<void>)[] = [];
const known = new Set<string>();
let passed = 0;

for (const pkg of packages) {
    const dir = basename(pkg.dir);
    const { bin = {} } = JSON.parse(readFileSync(join(pkg.dir, 'package.json'), 'utf8')) as {
        bin?: Record<string, string>;
    };

    for (const [name, target] of Object.entries(bin)) {
        const id = `${dir}/${name}`;
        known.add(id);

        if (only.length && !only.includes(dir)) continue;

        const path = join(installed ? join(installed, 'node_modules', pkg.name) : pkg.dir, target);
        const cases = CASES[id];

        if (!cases) {
            problems.push(`${id}: no smoke case. Add one to CASES in scripts/smoke.ts`);
            continue;
        }

        const planned: { label: string; run: () => Promise<string | null> }[] = 'neverRun' in cases
            ? [{
                label: `${id} (parsed only: ${cases.neverRun})`,
                run: async () => {
                    const result = await start(process.execPath, { args: ['--check', path], code: 0 });
                    return result.code === 0 ? null : result.output;
                },
            }]
            : cases.map((item) => ({
                label: [id, ...item.args].join(' '),
                run: async () => {
                    const result = await start(path, item);
                    const problem = check(pkg, item, result);
                    return problem && `${problem}\n${result.output.trim().slice(0, 1500)}`;
                },
            }));

        for (const { label, run } of planned) {
            jobs.push(async () => {
                const problem = await run().catch((error: Error) => `did not start: ${error.message}`);
                if (problem) problems.push(`${label}: ${problem}`);
                else passed++;
            });
        }
    }
}

// A renamed command must not leave its old case behind, looking like coverage.
for (const id of Object.keys(CASES)) {
    if (!known.has(id)) problems.push(`${id}: has a smoke case but is not in any bin map`);
}

const queue = jobs.values();
await Promise.all(
    Array.from({ length: Math.min(8, availableParallelism()) }, async () => {
        for (const job of queue) await job();
    }),
);

rmSync(work, { recursive: true, force: true });

if (problems.length) {
    console.error(`${problems.length} smoke check(s) failed:\n`);
    for (const problem of problems) console.error(`- ${problem}\n`);
    process.exit(1);
}

console.log(`${passed} smoke checks passed`);
