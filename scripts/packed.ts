// Install the packed tarballs in an empty folder and use them from there.
//
// The workspace hides two kinds of mistake: a file missing from `files`, because
// the whole directory is there, and a dependency nobody declared, because some
// other member brings it in. Neither survives `npm install`, so this packs every
// package, installs the lot with an isolated layout, imports every entry point
// and runs the smoke cases against the result.
//
// Needs a build first, and the network for the third-party dependencies.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { ROOT, isPublishable, readPackages, type Pkg } from './workspace.ts';

// Its entry points are Svelte source, for the consumer's compiler to read.
const NOT_IMPORTABLE = new Set(['@aibulat/svelte-admin-kit']);

type Manifest = Pkg & {
    main?: string;
    bin?: Record<string, string>;
    exports?: Record<string, string | Record<string, string> | null>;
};

const dir = mkdtempSync(join(tmpdir(), 'packed-'));
const problems: string[] = [];

function run(command: string, args: string[], cwd: string): Promise<string>
{
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = '';
        child.stdout.on('data', (data) => { output += data; });
        child.stderr.on('data', (data) => { output += data; });
        child.on('error', reject);
        child.on('close', (code) => {
            if (code === 0) resolve(output);
            else reject(new Error(`${command} ${args.join(' ')} exited ${code}\n${output.slice(-3000)}`));
        });
    });
}

try {
    const packages = readPackages().filter(isPublishable);

    // --ignore-scripts, because prepack would build everything a second time.
    const tarballs = Object.fromEntries(await Promise.all(packages.map(async (pkg) => {
        const args = ['pack', '--ignore-scripts', '--json', '--pack-destination', dir];
        const result = JSON.parse(await run('npm', args, pkg.dir));
        const [{ filename }] = Object.values(result) as { filename: string }[];
        return [pkg.name, `file:${join(dir, filename)}`];
    })));

    writeFileSync(join(dir, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies: tarballs }));

    // JSON is YAML. The overrides make the packages use each other's tarballs:
    // these versions may not be on the registry yet. Without `hoist: false` an
    // undeclared dependency would still be found.
    writeFileSync(join(dir, 'pnpm-workspace.yaml'), JSON.stringify({
        overrides: tarballs,
        hoist: false,
        autoInstallPeers: false,
        strictPeerDependencies: false,
        allowBuilds: { esbuild: true, posix: true, 'vue-demi': false },
    }));

    await run('pnpm', ['install', '--prod'], dir);

    const imports: string[] = [];

    for (const pkg of packages) {
        const home = join(dir, 'node_modules', pkg.name);
        const manifest = JSON.parse(readFileSync(join(home, 'package.json'), 'utf8')) as Manifest;
        const targets = [...Object.values(manifest.bin ?? {}), ...(manifest.main ? [manifest.main] : [])];

        if (!existsSync(join(home, 'LICENSE'))) problems.push(`${pkg.name}: no LICENSE in the tarball`);

        for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
            if (!target || subpath.includes('*')) continue;

            targets.push(...(typeof target === 'string' ? [target] : Object.values(target)));

            if (!/\.(json|css)$/.test(subpath) && !NOT_IMPORTABLE.has(pkg.name)) {
                imports.push(join(pkg.name, subpath));
            }
        }

        if (!manifest.exports && manifest.main) imports.push(pkg.name);

        for (const target of new Set(targets)) {
            if (!existsSync(join(home, target))) problems.push(`${pkg.name}: ${target} is not in the tarball`);
        }
    }

    // One process each, so that one cannot hide what another needs. Importing a
    // package must not run it, hence the check for output.
    await Promise.all(imports.map(async (name) => {
        try {
            const output = await run(process.execPath, ['--input-type=module', '--no-warnings', '-e', `await import(${JSON.stringify(name)})`], dir);
            if (output) problems.push(`import ${name}: printed ${JSON.stringify(output.slice(0, 200))}`);
        }
        catch (error) {
            problems.push(`import ${name}: ${(error as Error).message}`);
        }
    }));

    console.log(`${packages.length} packages installed as ${basename(dir)}, ${imports.length} entry points imported`);

    const smoke = spawnSync(process.execPath, [join(ROOT, 'scripts/smoke.ts')], {
        env: { ...process.env, SMOKE_ROOT: dir },
        stdio: 'inherit',
    });

    if (smoke.status !== 0) problems.push('the smoke cases failed against the installed packages');
}
catch (error) {
    problems.push((error as Error).message);
}
finally {
    rmSync(dir, { recursive: true, force: true });
}

if (problems.length) {
    console.error(`${problems.length} problem(s) with the packed packages:\n`);
    for (const problem of problems) console.error(`- ${problem}\n`);
    process.exit(1);
}
