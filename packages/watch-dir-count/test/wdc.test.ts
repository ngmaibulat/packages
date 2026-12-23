import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs/promises'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'

import { ConfigError, getConfig } from '@/config'
import { createWatcher, exec, parseCommand } from '@/lib'
import { renderEmail } from '@/render'

const root = path.resolve(import.meta.dirname, '..')

async function tmp(t: TestContext) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wdc-'))
    t.after(() => fs.rm(dir, { recursive: true, force: true }))
    return dir
}

function silence(t: TestContext) {
    const errors: string[] = []
    t.mock.method(console, 'log', () => {})
    t.mock.method(console, 'error', (text: string) => errors.push(text))
    return errors
}

/** Accepts everything. `messages` holds the envelope and data of each email. */
async function smtpServer(t: TestContext) {
    const messages: string[] = []
    const server = net.createServer((socket) => {
        let text = ''
        let data = false
        socket.on('error', () => {})
        socket.write('220 test\r\n')
        socket.on('data', (chunk) => {
            text += chunk
            while (text.includes(data ? '\r\n.\r\n' : '\r\n')) {
                const end = data ? '\r\n.\r\n' : '\r\n'
                const line = text.slice(0, text.indexOf(end))
                text = text.slice(line.length + end.length)
                if (/^MAIL/.test(line) && !data) messages.push('')
                if (data || /^(MAIL|RCPT)/.test(line)) messages[messages.length - 1] += `${line}\n`
                data = !data && line === 'DATA'
                socket.write(data ? '354 go\r\n' : line === 'QUIT' ? '221 bye\r\n' : '250 ok\r\n')
            }
        })
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    return { messages, port: (server.address() as net.AddressInfo).port }
}

/** Run the real command until `done` says so, then stop it. */
async function wdc(cwd: string, env: Record<string, string>, done: (output: string) => boolean = () => false) {
    const child = spawn(
        process.execPath,
        ['--no-warnings', '--import', path.join(root, 'test/register.ts'), path.join(root, 'src/index.ts')],
        { cwd, env: { PATH: process.env.PATH, ...env }, timeout: 15_000 },
    )
    let output = ''
    const watch = (chunk: Buffer) => {
        output += chunk
        if (done(output)) child.kill('SIGKILL')
    }
    child.stdout.on('data', watch)
    child.stderr.on('data', watch)
    const [code] = await once(child, 'close')
    return { code, output }
}

test('settings are checked, and have defaults', () => {
    assert.deepEqual(getConfig({}), {
        interval: 1000,
        threshold: 0,
        dir: '.',
        exec: 'ls -la',
        email: undefined,
    })
    assert.equal(getConfig({ INTERVAL: '60' }).interval, 60_000)
    assert.equal(getConfig({ INTERVAL: '0' }).interval, 1000)
    assert.deepEqual(getConfig({ EMAIL_TO: 'a@x.y, B <b@x.y>,' }).email?.to, ['a@x.y', 'B <b@x.y>'])

    for (const env of [
        { INTERVAL: 'abc' },
        { INTERVAL: '99999999999' },
        { INTERVAL: '-5' },
        { THRESHOLD: 'many' },
        { EMAIL_TO: 'a@x.y', EMAIL_SUBJECT: 'x\nBcc: z@x.y' },
        { EMAIL_TO: 'a@x.y', EMAIL_REPEAT: 'daily' },
    ]) {
        assert.throws(() => getConfig(env), ConfigError, JSON.stringify(env))
    }
})

test('values are put into the command as they are', () => {
    assert.deepEqual(parseCommand('echo {{dir}} n={{count}}', '/my $& dir', 3), ['echo', '/my $& dir', 'n=3'])
})

test('a command that did not run has no exit code', async () => {
    assert.equal(await exec('sh', ['-c', 'exit 3']), 3)
    assert.equal(await exec('no-such-command', []), 'could not start: ENOENT')
    assert.equal(await exec('sh', ['-c', 'kill -9 $$']), 'ended by SIGKILL')
})

test('headers are not HTML, the body is', async (t) => {
    const email = { from: 'Ops <o@x.y>', to: ['a@x.y'], subject: 'A & B', template: undefined }
    const eml = renderEmail(email, '/a<b>', 5, 'ls', 'could not start')
    assert.match(eml, /^From: Ops <o@x\.y>\nTo: a@x\.y\nSubject: A & B\n/)
    assert.match(eml, /<td>\/a&lt;b&gt;<\/td>/)
    assert.match(eml, /could not start/)

    const template = path.join(await tmp(t), 'own.eml')
    await fs.writeFile(template, 'Subject: {{directory}}\n\n{{directory}}')
    assert.throws(() => renderEmail({ ...email, template }, 'a\nBcc: z@x.y', 5, 'ls', 0), /line break/)
})

test('watching goes on when the directory or the template is missing', async (t) => {
    const errors = silence(t)
    const dir = path.join(await tmp(t), 'queue')
    const sent: string[] = []
    const env = { DIR: dir, EXEC: 'true', EMAIL_TO: 'a@x.y' }
    const send = async (eml: string) => sent.push(eml) > 0

    const check = createWatcher(getConfig(env), send)
    await check()
    assert.match(errors.join(), /Directory not found/)
    await fs.mkdir(dir)
    await fs.writeFile(path.join(dir, 'a'), '')
    await check()
    assert.equal(sent.length, 1)

    await fs.rm(dir, { recursive: true })
    await check()
    assert.equal(errors.filter((text) => /Directory not found/.test(text)).length, 2)
    await fs.mkdir(dir)
    await fs.writeFile(path.join(dir, 'a'), '')
    await check()
    assert.equal(sent.length, 2)
    sent.length = 1

    await createWatcher(getConfig({ ...env, EMAIL_TEMPLATE: '/no/such.eml' }), send)()
    assert.match(errors.join(), /such\.eml/)
    await createWatcher(getConfig({ ...env, EMAIL_TO: '' }), send)()
    assert.equal(sent.length, 1)
})

test('EMAIL_REPEAT limits the emails while over the threshold', async (t) => {
    silence(t)
    const dir = await tmp(t)
    const file = path.join(dir, 'a')
    let time = 0

    const count = async (repeat: string | undefined, fail = false) => {
        let sent = 0
        const env = { DIR: dir, EXEC: 'true', EMAIL_TO: 'a@x.y', EMAIL_REPEAT: repeat }
        const check = createWatcher(getConfig(env), async () => (sent++, !fail), () => time)
        const at = async (seconds: number, full: boolean) => {
            time = seconds * 1000
            await (full ? fs.writeFile(file, '') : fs.rm(file, { force: true }))
            await check()
            return sent
        }
        return [await at(1, true), await at(5, true), await at(12, true), await at(13, false), await at(14, true)]
    }

    assert.deepEqual(await count(undefined), [1, 2, 3, 3, 4])
    assert.deepEqual(await count('0'), [1, 1, 1, 1, 2])
    assert.deepEqual(await count('10'), [1, 1, 2, 2, 3])
    assert.deepEqual(await count('0', true), [1, 2, 3, 3, 4], 'an email that failed is tried again')
})

test('the command: bad settings exit 2 with one line', async (t) => {
    const dir = await tmp(t)
    const bad = await wdc(dir, { INTERVAL: 'abc' })
    assert.equal(bad.code, 2)
    assert.equal(bad.output, 'wdc: INTERVAL must be a number from 0 to 2147483, not "abc"\n')

    for (const text of ['{nope', 'null', '[]', '{"streams": [{"path": "log.cfg.json/x.log"}]}']) {
        await fs.writeFile(path.join(dir, 'log.cfg.json'), text)
        const log = await wdc(dir, {})
        assert.equal(log.code, 2, text)
        assert.match(log.output, /^wdc: log\.cfg\.json: .*\n$/)
    }
})

test('the command: sends a report, without log.cfg.json, to every address', async (t) => {
    const dir = await tmp(t)
    await fs.writeFile(path.join(dir, 'a'), '')
    const { messages, port } = await smtpServer(t)
    const env = {
        EXEC: 'no-such-command',
        EMAIL_FROM: 'Ops <o@x.y>',
        EMAIL_TO: 'a@x.y,b@x.y',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(port),
    }
    const { output } = await wdc(dir, env, () => messages.some((m) => m.includes('</html>')))
    assert.match(output, /count=1/)
    assert.match(messages[0]!, /MAIL FROM:<o@x\.y>\nRCPT TO:<a@x\.y>\nRCPT TO:<b@x\.y>\nFrom: Ops <o@x\.y>/)
    assert.match(messages[0]!, /could not start: ENOENT/)
})
