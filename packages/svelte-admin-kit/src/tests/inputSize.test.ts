import { describe, expect, it } from 'vitest';

/*
 * The compact input size (`size="sm"` on TextInput and Select).
 *
 * `.sak-input-sm` sets the whole `padding` shorthand, and `.sak-input-select`
 * reserves the chevron's room with `padding-right`. Both are single-class
 * selectors, so whichever comes LATER in the file wins — and a compact select
 * whose text runs under its own chevron is the failure. The pair rule
 * `.sak-input-select.sak-input-sm` is what settles it, whatever the order.
 *
 * Asserted against the stylesheet source, for the reason dialogScroll.test.ts
 * gives: jsdom computes no layout, so a rendered check would pin nothing.
 */
const CSS = Object.values(
	import.meta.glob('../lib/controls/inputSurface.css', {
		query: '?raw',
		import: 'default',
		eager: true
	}) as Record<string, string>
)[0].replace(/\/\*[\s\S]*?\*\//g, '');

function block(selector: string): string {
	const start = CSS.indexOf(selector + ' {');
	expect(start, `no rule for ${selector}`).toBeGreaterThan(-1);
	return CSS.slice(start, CSS.indexOf('}', start)).replace(/\s+/g, ' ');
}

describe('inputSurface.css — the sm size', () => {
	it('gives the compact field the button sm height', () => {
		expect(block('.sak-input-sm')).toContain('min-height: var(--sak-height-sm');
	});

	it('keeps room for the chevron on a compact select', () => {
		expect(block('.sak-input-select.sak-input-sm')).toMatch(/padding-inline-end: \d/);
	});
});
