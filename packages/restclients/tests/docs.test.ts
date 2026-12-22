/*
Compiles every example in the README and on the docs site against the sources.

Each example becomes a file of its own, with the imports of its page and an
`api` in front of it, because that is how a reader takes them.
*/

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const docs = path.resolve(root, '../../apps/docs/restclients');

/* What an example may take from the text around it. */
const context: Record<string, Array<{name: string, code: string}>> = {
    core: [{name: 'Thing', code: 'interface Thing {id: number}'}],
    ipinfo: [{name: 'info', code: "declare const info: import('@aibulat/restclients/ipinfo').IpInfo;"}],
    worldbank: [{
        name: 'body',
        code: "declare const body: import('@aibulat/restclients/worldbank').WorldBankPayload<{id: string}>;"
    }]
};

const importLine = /^import (type )?\{([^}]*)\} from '([^']+)';\n?/gm;


function examples(page: string, text: string): Array<{name: string, code: string}>
{
    const blocks = [...text.matchAll(/^```(js|ts)\n([\s\S]*?)^```/gm)]
        .map(([, lang, code]) => ({lang, code: code!}))
        /* A ts block without any of these is a list of signatures. */
        .filter(({lang, code}) => lang === 'js' || /\b(new|await|import) /.test(code));

    const imports = new Set<string>();

    for (const {code} of blocks) {
        for (const [, type, names, from] of code.matchAll(importLine)) {
            for (const name of names!.split(',')) {
                imports.add(`import ${type ?? ''}{${name.trim()}} from '${from}';`);
            }
        }
    }

    /* One class per name, however many blocks import it. */
    const unique = new Map([...imports].map((line) => [/\{(.*)\}/.exec(line)![1], line]));
    const client = [...unique.keys()].find((name) => name!.endsWith('Api') && name !== 'BaseApi');

    return blocks.map(({code}, index) => {
        const body = code.replace(importLine, '');
        const declares = (name: string) => new RegExp(`\\b(const|let|class|interface) ${name}\\b`).test(body);
        const extra = (context[page] ?? []).filter(({name}) => !declares(name)).map((entry) => entry.code);

        if (client && !declares('api')) {
            extra.push(`const api = new ${client}();`);
        }

        return {
            name: `${page}-${index + 1}.ts`,
            code: [...unique.values(), ...extra, '{', body, '}', 'export {};', ''].join('\n')
        };
    });
}


test('the documented examples compile', (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'restclients-docs-'));
    t.after(() => fs.rmSync(dir, {recursive: true, force: true}));

    const pages = fs.readdirSync(docs).filter((file) => file.endsWith('.md'));
    const files = [
        ...pages.flatMap((file) => examples(path.basename(file, '.md'), fs.readFileSync(path.join(docs, file), 'utf8'))),
        ...examples('readme', fs.readFileSync(path.join(root, 'README.md'), 'utf8'))
    ];

    assert.ok(files.length > 25, `only ${files.length} examples found`);

    for (const {name, code} of files) {
        fs.writeFileSync(path.join(dir, name), code);
    }

    fs.writeFileSync(path.join(dir, 'package.json'), '{"type": "module"}');
    fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({
        extends: path.join(root, 'tsconfig.json'),
        compilerOptions: {
            noEmit: true,
            noUnusedLocals: false,
            rootDir: '/',
            typeRoots: [path.join(root, 'node_modules/@types')],
            types: ['node'],
            paths: {'@aibulat/restclients/*': [path.join(root, 'src/*/index.ts')]}
        },
        include: ['*.ts']
    }));

    const tsc = spawnSync(
        process.execPath,
        [path.join(root, 'node_modules/typescript/bin/tsc'), '-p', dir, '--pretty', 'false'],
        {encoding: 'utf8'}
    );

    assert.equal(tsc.status, 0, tsc.stdout + tsc.stderr);
});
