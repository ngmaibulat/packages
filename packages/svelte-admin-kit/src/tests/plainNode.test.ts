import { describe, expect, it } from 'vitest';

// A server loads these entries with Node itself, which does not guess the ending of a file.
const SOURCES = import.meta.glob(
	['../lib/folders/*.ts', '../lib/filters/*.ts', '!../lib/folders/sidebar.ts'],
	{
		...{ query: '?raw', import: 'default' },
		eager: true
	}
) as Record<string, string>;

describe('entries without Svelte', () => {
	it.each(Object.entries(SOURCES))('%s names the files it loads with their ending', (_, code) => {
		const from = [...code.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
		expect(from.filter((f) => !/^\.\.?\/.*\.js$/.test(f))).toEqual([]);
	});
});
