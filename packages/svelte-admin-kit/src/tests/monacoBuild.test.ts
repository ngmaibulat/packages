import { svelte } from '@sveltejs/vite-plugin-svelte';
import { build } from 'vite';
import { expect, it } from 'vitest';

const APP = `import { ensureMonacoConfigured } from '/src/lib/editor/index.ts'; ensureMonacoConfigured();`;

// Build `./editor` the way a consumer does. An unresolved worker is only a
// warning (monaco is an optional peer), so a green build proves nothing: look
// for the worker in the output.
it('a consumer build of ./editor contains the monaco worker', { timeout: 60_000 }, async () => {
	const result = await build({
		configFile: false,
		logLevel: 'silent',
		plugins: [
			svelte({ compilerOptions: { runes: true } }),
			{
				name: 'app',
				resolveId: (id) => (id === 'virtual:app' ? id : undefined),
				load: (id) => (id === 'virtual:app' ? APP : undefined)
			}
		],
		build: { write: false, minify: false, rollupOptions: { input: 'virtual:app' } }
	});
	const { output } = Array.isArray(result)
		? result[0]
		: (result as { output: { fileName: string }[] });
	const names = output.map((file) => file.fileName);
	expect(names.filter((name) => /editor\.worker.*\.js$/.test(name))).toHaveLength(1);
});
