import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmod, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import * as pty from '@lydell/node-pty';

import { formatJsonText } from '../src/json.ts';
import { displayHeader, hideCredentials } from '../src/secrets.ts';
import { binPath } from './helpers/run.ts';
import { startServer, type Fixture } from './helpers/server.ts';

const JSON_BODY = '{"id":12345678901234567890,"big":1e400,"a":1,"a":2, "s":"\\u00e9 {"}';
const LATIN1 = Buffer.from([0x63, 0x61, 0x66, 0xe9]);
const BINARY = Buffer.from([0xff, 0xfe, 0x00, 0x80, 0x0a]);

let echo: Fixture;
let other: Fixture;
let special: http.Server;
let base = '';
let dir = '';

test.before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'aibulat-http-fixes-'));
    echo = await startServer();
    other = await startServer();
    special = http.createServer((req, res) => {
        const send = (type: string | null, body: Buffer | string): void => {
            if (type !== null) res.setHeader('content-type', type);
            res.end(body);
        };

        switch (req.url) {
            case '/json':
                return send('application/json', JSON_BODY);
            case '/latin1':
                return send('text/plain; charset=iso-8859-1', LATIN1);
            case '/binary':
                return send(null, BINARY);
            case '/none':
                return void res.writeHead(204).end();
            case '/cut':
                res.writeHead(200, { 'content-length': '1000' });
                return void res.write('half', () => setTimeout(() => res.destroy(), 50));
            case '/events':
                res.writeHead(200, { 'content-type': 'text/event-stream' });
                return void res.write('data: one\n\n');
            default:
                return send('text/plain', 'x'.repeat(5_000_000));
        }
    });
    special.listen(0, '127.0.0.1');
    await once(special, 'listening');
    base = `http://127.0.0.1:${(special.address() as AddressInfo).port}`;
});

test.after(async () => {
    special.closeAllConnections();
    special.close();
    await Promise.all([echo.close(), other.close(), rm(dir, { recursive: true, force: true })]);
});

interface Outcome {
    code: number | null;
    stdout: Buffer;
    stderr: string;
}

/** `stdin: 'open'` is a pipe that never delivers and never ends. */
async function run(bin: string, args: string[], stdin: string | Buffer | 'open' = ''): Promise<Outcome> {
    const child = spawn(process.execPath, [binPath(bin), ...args], {
        env: { ...process.env, NO_COLOR: '1' },
        timeout: 15_000,
    });
    const stdout: Buffer[] = [];
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk));
    if (stdin !== 'open') child.stdin.end(stdin);
    const [code] = (await once(child, 'close')) as [number | null];
    return { code, stdout: Buffer.concat(stdout), stderr };
}

/** Run in a real terminal, typing `input` once `prompt` has been printed. */
async function inTerminal(bin: string, args: string[], prompt?: string, input = ''): Promise<string> {
    const terminal = pty.spawn(process.execPath, [binPath(bin), ...args], {
        env: { ...process.env, NO_COLOR: '1', TERM: 'xterm' },
    });
    const limit = setTimeout(() => terminal.kill('SIGKILL'), 15_000);
    let output = '';
    let typed = false;
    terminal.onData((chunk) => {
        output += chunk;
        if (prompt !== undefined && !typed && output.includes(prompt)) {
            typed = true;
            terminal.write(input);
        }
    });
    await new Promise<void>((resolve) => terminal.onExit(() => resolve()));
    clearTimeout(limit);
    return output.replaceAll('\r', '');
}

test('the password prompt never shows the password', async () => {
    const output = await inTerminal('get', [`${echo.origin}/text`, '-a', 'me'], 'password for me: ', 'hunteX\u007fr2\r');

    assert.match(output, /plain text body/);
    assert.doesNotMatch(output, /hunt|\*/);
    const sent = echo.last()?.headers.authorization ?? '';
    assert.equal(Buffer.from(sent.slice('Basic '.length), 'base64').toString(), 'me:hunter2');
});

test('credentials in the URL are used and not shown', async () => {
    const target = `${echo.origin}/text`.replace('//', '//us%40er:p%3Ass@');
    const { code, stdout } = await run('get', [target, '-v']);
    assert.equal(code, 0);
    assert.doesNotMatch(stdout.toString(), /p%3Ass|p:ss/);
    assert.equal(echo.last()?.headers.authorization, `Basic ${btoa('us@er:p:ss')}`);

    const bad = await run('get', ['http://me:hunter2@bad host/']);
    assert.equal(bad.code, 2);
    assert.doesNotMatch(bad.stderr, /hunter2/);
    assert.equal(hideCredentials('me:pw@host'), '***@host');
});

test('a redirect to another site takes no secrets along', async () => {
    const headers = ['X-Api-Key:k', 'Proxy-Authorization:p', 'Cookie:c=1', 'X-Custom:z', 'Accept-Language:de'];
    const to = encodeURIComponent(`${other.origin}/echo`);
    const args = [`${echo.origin}/redirect-elsewhere?to=${to}`, '-L', '-a', 'u:p', ...headers];
    assert.equal((await run('get', args)).code, 0);

    const seen = other.last()?.headers ?? {};
    for (const name of ['x-api-key', 'proxy-authorization', 'cookie', 'x-custom', 'authorization']) {
        assert.equal(seen[name], undefined, name);
    }
    assert.equal(seen['accept-language'], 'de');

    // The same site gets them again.
    await run('get', [`${echo.origin}/redirect/1`, '-L', ...headers]);
    assert.equal(echo.last()?.headers['x-api-key'], 'k');
});

test('--offline hides credentials of every kind', async () => {
    const args = ['example.com', '--offline', 'X-Api-Key:s3cret', 'Cookie:a=s3cret', 'X-Auth-Token:s3cret', 'Accept:x/y'];
    const { stdout } = await run('get', args);
    assert.doesNotMatch(stdout.toString(), /s3cret/);
    assert.match(stdout.toString(), /accept: x\/y/);
    assert.equal(displayHeader('Authorization', 'Bearer abc'), 'Bearer ********');
    assert.equal(displayHeader('Authorization', 'abc'), '********');
});

test('-o replaces a file only once the download is complete', async () => {
    const file = path.join(dir, 'keep.txt');
    const link = path.join(dir, 'link.txt');
    await writeFile(file, 'precious');
    await chmod(file, 0o600);
    await symlink(file, link);

    const cut = await run('get', [`${base}/cut`, '-o', file]);
    assert.equal(cut.code, 1);
    assert.doesNotMatch(cut.stderr, /cannot write/);
    assert.equal(await readFile(file, 'utf8'), 'precious');
    assert.deepEqual((await readdir(dir)).sort(), ['keep.txt', 'link.txt']);

    assert.equal((await run('get', [`${echo.origin}/text`, '-o', link])).code, 0);
    assert.equal(await readFile(file, 'utf8'), 'plain text body');
    assert.equal((await stat(file)).mode & 0o777, 0o600);

    assert.equal((await run('get', [`${echo.origin}/text`, '-o', '/dev/null'])).code, 0);
    assert.match((await run('get', [`${echo.origin}/text`, '-o', `${dir}/no/x`])).stderr, /cannot write .*ENOENT/);

    assert.equal((await run('get', [`${base}/none`, '-o', path.join(dir, 'empty')])).code, 0);
    assert.equal((await stat(path.join(dir, 'empty'))).size, 0);
});

test('an interrupted download leaves nothing behind', async () => {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
        const target = path.join(dir, `stopped-${signal}`);
        const child = spawn(process.execPath, [binPath('get'), `${base}/events`, '-o', target], { timeout: 15_000 });
        const files = async () => (await readdir(dir)).filter((name) => name.includes(`stopped-${signal}`));
        const closed = once(child, 'close');

        while ((await files()).length === 0 && child.exitCode === null) {
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
        child.kill(signal);
        assert.deepEqual(await closed, [null, signal]);
        assert.deepEqual(await files(), []);
    }
});

test('piped output is exactly what the server sent', async () => {
    assert.equal((await run('get', [`${base}/json`])).stdout.toString(), JSON_BODY);
    assert.deepEqual((await run('get', [`${base}/latin1`])).stdout, LATIN1);
    assert.deepEqual((await run('get', [`${base}/binary`])).stdout, BINARY);
});

test('displayed JSON keeps every number and key', async () => {
    const pretty = '{\n  "id": 12345678901234567890,\n  "big": 1e400,\n  "a": 1,\n  "a": 2,\n  "s": "é {"\n}';
    assert.equal(formatJsonText(JSON_BODY, null), pretty);
    const shown = await inTerminal('get', [`${base}/json`, '--body']);
    assert.equal(shown, `${pretty}\n`);
    assert.equal(await inTerminal('get', [`${base}/latin1`, '--body']), 'café\n');
});

test('numbers in request items are sent as typed', async () => {
    const file = path.join(dir, 'n.json');
    await writeFile(file, '[12345678901234567891]\n');
    await run('post', [`${echo.origin}/x`, 'id:=12345678901234567890', `f:=@${file}`, '__proto__=x']);
    assert.equal(
        echo.last()?.body.toString(),
        '{"id":12345678901234567890,"f":[12345678901234567891],"__proto__":"x"}',
    );
});

test('stdin is left alone where it cannot matter, and never waited on for ever', async (t) => {
    const at = `${echo.origin}/x`;

    await t.test('--ignore-stdin', async () => {
        assert.equal((await run('httpc', [at, '--ignore-stdin'], 'a\nb\n')).code, 0);
        assert.equal(echo.last()?.method, 'GET');
        await run('delete', [at, '--ignore-stdin'], 'a\nb\n');
        assert.equal(echo.last()?.body.length, 0);
    });
    await t.test('piped input still makes httpc a POST', async () => {
        await run('httpc', [at], 'data');
        assert.equal(echo.last()?.method, 'POST');
    });
    await t.test('--version, --help and an explicit GET do not read it', async () => {
        const all = await Promise.all([
            run('httpc', ['--version'], 'open'),
            run('httpc', ['--help'], 'open'),
            run('httpc', ['get', at], 'open'),
        ]);
        assert.deepEqual(all.map((r) => r.code), [0, 0, 0]);
    });
    await t.test('--timeout ends the wait', async () => {
        const all = await Promise.all(['httpc', 'delete', 'post'].map((bin) => run(bin, [at, '--timeout', '1'], 'open')));
        assert.deepEqual(all.map((r) => r.code), [3, 3, 3]);
        assert.match(all[0]?.stderr ?? '', /no input on stdin for 1s/);
    });
});

test('a reader that stops early is not an error', async () => {
    const child = spawn('sh', ['-c', '"$0" "$1" "$2" | head -c 5', process.execPath, binPath('get'), `${base}/large`]);
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (out += chunk));
    await once(child, 'close');
    assert.equal(out, 'xxxxx');
});

test('events are shown as they arrive', async (t) => {
    const child = spawn(process.execPath, [binPath('get'), `${base}/events`]);
    t.after(() => child.kill());
    const [chunk] = (await once(child.stdout, 'data', { signal: AbortSignal.timeout(5000) })) as [Buffer];
    assert.equal(chunk.toString(), 'data: one\n\n');
});

test('QUERY keeps its body across a 302', async () => {
    await run('query', [`${echo.origin}/redirect/1`, '-L', 'a=1']);
    assert.equal(echo.last()?.method, 'QUERY');
    assert.equal(echo.last()?.body.toString(), '{"a":"1"}');
    assert.equal(echo.last()?.headers['content-type'], 'application/json');
});

test('request details', async (t) => {
    const at = `${echo.origin}/x`;
    const bio = path.join(dir, 'bio');
    await writeFile(bio, ' two spaces \n');

    await t.test('the query already in the URL is not re-encoded', async () => {
        await run('get', [`${at}?sig=a%2fb+c~(d)`, 'x==1 2']);
        assert.equal(echo.last()?.url, '/x?sig=a%2fb+c~(d)&x=1+2');
    });
    await t.test('Content-Type: removes the header', async () => {
        await run('post', [at, 'a=1', 'Content-Type:']);
        assert.equal(echo.last()?.headers['content-type'], undefined);
        assert.equal(echo.last()?.body.toString(), '{"a":"1"}');
    });
    await t.test('--form keeps the whitespace of a file', async () => {
        await run('post', [at, '--form', `bio=@${bio}`]);
        assert.equal(new URLSearchParams(echo.last()?.body.toString()).get('bio'), ' two spaces \n');
    });
    await t.test('localhost is a host and not a method', async () => {
        const { stdout } = await run('httpc', ['localhost', 'name=x', '--offline']);
        assert.match(stdout.toString(), /^POST \/ /);
        assert.match(stdout.toString(), /host: localhost/);
        const purge = await run('httpc', ['purge', 'example.com', '--offline']);
        assert.match(purge.stdout.toString(), /^PURGE \/ /);
    });
    await t.test('two bodies, or a Host header, are refused', async () => {
        assert.equal((await run('post', [at, '--raw', 'x', 'a=1'])).code, 2);
        assert.equal((await run('post', [at, '--raw', 'x', '--file', bio])).code, 2);
        assert.equal((await run('get', [at, 'Host:other'])).code, 2);
    });
});
