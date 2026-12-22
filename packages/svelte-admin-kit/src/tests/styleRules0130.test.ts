import { describe, expect, it } from 'vitest';

/* CSS facts from 0.13.0, asserted against the sources (see styleRules090). */
const SOURCES = import.meta.glob(
	[
		'../lib/overlay/dialog.css',
		'../lib/overlay/Drawer.svelte',
		'../lib/overlay/ConfirmDialog.svelte'
	],
	{ query: '?raw', import: 'default', eager: true }
) as Record<string, string>;

function source(name: string): string {
	const entry = Object.entries(SOURCES).find(([path]) => path.endsWith(name));
	expect(entry, `missing ${name}`).toBeDefined();
	return entry![1].replace(/\/\*[\s\S]*?\*\//g, '');
}

function block(css: string, selector: string): string {
	const start = css.indexOf(selector + ' {');
	expect(start, `no rule for ${selector}`).toBeGreaterThan(-1);
	return css.slice(start, css.indexOf('}', start)).replace(/\s+/g, ' ');
}

describe('a long word in a title', () => {
	it('wraps in Dialog, and ✕ keeps its size', () => {
		const css = source('dialog.css');
		const title = block(css, '.sak-dialog-title');
		expect(title).toContain('min-width: 0');
		expect(title).toContain('overflow-wrap: anywhere');
		expect(block(css, '.sak-dialog-head > .sak-btn')).toContain('flex-shrink: 0');
	});

	it('wraps in Drawer and in the alert confirm', () => {
		const drawer = block(source('Drawer.svelte'), 'h2');
		expect(drawer).toContain('min-width: 0');
		expect(drawer).toContain('overflow-wrap: anywhere');
		expect(block(source('ConfirmDialog.svelte'), '.sak-confirm-title')).toContain(
			'overflow-wrap: anywhere'
		);
	});
});

describe('DialogPinned', () => {
	const css = source('dialog.css');
	const media = css.slice(css.indexOf('@media (min-height: 30rem)'));

	it('is sticky only on a screen that has the height', () => {
		expect(block(css, '.sak-dialog-pinned')).not.toContain('sticky');
		expect(block(media, '.sak-dialog-pinned')).toContain('position: sticky');
	});

	it('stops at the top edge of the body, not one padding below it', () => {
		const pad = 'calc(-1 * var(--sak-dialog-body-pad-y, 1.5rem))';
		expect(block(css, '.sak-dialog-pinned')).toContain(`margin-top: ${pad}`);
		expect(block(media, '.sak-dialog-pinned')).toContain(` top: ${pad}`);
	});

	it('leaves room above a focused field', () => {
		expect(block(media, '.sak-dialog-body:has(.sak-dialog-pinned)')).toContain(
			'scroll-padding-top: var(--_sak-pinned-height'
		);
	});
});
