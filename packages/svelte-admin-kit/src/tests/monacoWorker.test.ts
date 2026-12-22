// @ts-expect-error -- this browser package has no Node types on purpose
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import setup from '../lib/editor/monacoSetup.ts?raw';

// A consumer's `vite build` can succeed even when this path does not resolve
// (monaco is an optional peer), and the page then throws. Resolve it the way
// the package's `exports` map does, so a monaco version that moves the worker
// fails here instead.
it('the monaco worker that monacoSetup imports exists in the installed monaco', () => {
	const specifier = setup.match(/from '(monaco-editor\/[^']+)\?worker'/)?.[1];
	expect(specifier).toBeDefined();

	const file = new URL(import.meta.resolve(specifier!));
	expect(existsSync(file) || existsSync(new URL(`${file.href}.js`)), file.href).toBe(true);
});
