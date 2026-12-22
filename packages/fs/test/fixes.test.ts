import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test, { type TestContext } from 'node:test'

import { formatDate } from '@/bin/date'
import { formatTable } from '@/bin/actions/ls'
import { lsDirEx } from '@/dir'
import { moveFile } from '@/ops'
import packageJson from '$/package.json' with { type: 'json' }

const root = path.resolve(import.meta.dirname, '..')

async function tmp(t: TestContext) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fs-'))
    t.after(() => fs.rm(dir, { recursive: true, force: true }))
    return dir
}

function cli(...args: string[]) {
    return spawnSync(
        process.execPath,
        ['--no-warnings', '--import', './test/register.ts', 'src/bin/fs.ts', ...args],
        { cwd: root, encoding: 'utf8', timeout: 20_000 },
    )
}

test('dates show the month and the day of the month', () => {
    assert.equal(formatDate(new Date(2026, 11, 22, 3, 4)), '2026-12-22 03:04')
    assert.equal(formatDate(new Date(2026, 0, 1, 23, 59)), '2026-01-01 23:59')
})

test('a group or user without a name is shown as a number', async (t) => {
    const dir = await tmp(t)
    await fs.writeFile(path.join(dir, 'a'), '')
    const data = await lsDirEx(dir)
    data.files[0]!.stat.gid = 987654
    data.files[0]!.groupinfo = undefined
    assert.match(formatTable(data), /987654/)
})

test('listing survives a group this machine does not know', async (t) => {
    const dir = await tmp(t)
    await fs.writeFile(path.join(dir, 'a'), '')
    const real = fs.stat
    t.mock.method(fs, 'stat', async (file: string) => Object.assign(await real(file), { gid: 987654 }))
    const { files } = await lsDirEx(dir)
    assert.equal(files.length, 1)
    assert.equal(files[0]!.groupinfo, undefined)
})

test('hashes skips what is not a file and reports what cannot be read', async (t) => {
    const dir = await tmp(t)
    await fs.writeFile(path.join(dir, 'good'), 'abc')
    await fs.mkdir(path.join(dir, 'folder'))
    await fs.symlink(path.join(dir, 'folder'), path.join(dir, 'link'))
    execFileSync('mkfifo', [path.join(dir, 'pipe')])

    const fine = cli('hashes', '-d', dir)
    assert.equal(fine.status, 0, fine.stderr)
    assert.match(fine.stdout, /900150983cd24fb0d6963f7d28e17f72/)
    assert.doesNotMatch(fine.stdout, /link|pipe/)

    if (process.getuid?.() === 0) return // root can read everything
    await fs.writeFile(path.join(dir, 'secret'), 'x', { mode: 0 })
    const partly = cli('hashes', '-d', dir)
    assert.equal(partly.status, 1, partly.stderr)
    assert.match(partly.stdout, /900150983cd24fb0d6963f7d28e17f72/)
    assert.match(partly.stdout, /EACCES/)
})

test('moveFile copies to another disk, and never loses the original', async (t) => {
    const dir = await tmp(t)
    const src = path.join(dir, 'src')
    const dst = path.join(dir, 'dst')
    const real = fs.rename
    t.mock.method(fs, 'rename', async (from: string, to: string) => {
        if (from === src) throw Object.assign(new Error('other disk'), { code: 'EXDEV' })
        return real(from, to)
    })

    await fs.writeFile(src, 'data', { mode: 0o640 })
    await fs.writeFile(dst, 'old')
    assert.equal(await moveFile(src, dst), true)
    assert.equal(await fs.readFile(dst, 'utf8'), 'data')
    assert.equal((await fs.stat(dst)).mode & 0o777, 0o640)
    assert.deepEqual(await fs.readdir(dir), ['dst'])

    await fs.writeFile(src, 'again')
    assert.equal(await moveFile(src, path.join(dir, 'no', 'dst')), false)
    assert.equal(await fs.readFile(src, 'utf8'), 'again')
    assert.deepEqual((await fs.readdir(dir)).sort(), ['dst', 'src'])
})

test('--version is the package version', () => {
    assert.equal(cli('--version').stdout.trim(), packageJson.version)
})
