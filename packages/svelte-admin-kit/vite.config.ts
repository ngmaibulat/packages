import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [svelte({ compilerOptions: { runes: true } })],
	test: {
		// Vitest stubs CSS modules to an empty string by default, which also
		// empties `?raw` imports of them — and themeTokens.test.ts reads the
		// stylesheets as text.
		css: true,
		expect: { requireAssertions: true },
		projects: [
			{
				extends: true,
				test: {
					name: 'node',
					environment: 'node',
					include: ['src/tests/**/*.test.ts'],
					exclude: ['src/tests/**/*.dom.test.ts']
				}
			},
			{
				// Tests that mount a component. The `browser` condition picks
				// Svelte's client runtime; the tests above render with
				// `svelte/server`, so the two cannot share a project.
				extends: true,
				resolve: { conditions: ['browser'] },
				test: {
					name: 'dom',
					environment: 'jsdom',
					// `.svelte.ts` for a test that uses runes itself.
					include: ['src/tests/**/*.dom.test.ts', 'src/tests/**/*.dom.test.svelte.ts']
				}
			}
		]
	}
});
