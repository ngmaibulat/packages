import { describe, expect, it } from 'vitest';

/*
 * CSS facts from 0.9.0 that a rendered test cannot see (the node environment
 * computes no styles). Asserted against the stylesheet sources, the pattern of
 * inputSize.test.ts and dialogScroll.test.ts.
 */
const SOURCES = import.meta.glob(
	[
		'../lib/controls/inputSurface.css',
		'../lib/data/Badge.svelte',
		'../lib/controls/RadioGroup.svelte',
		'../lib/controls/Button.svelte'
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

describe('date and time fields keep their picker icon', () => {
	it('puts the indicator back on every .sak-input', () => {
		const rule = block(source('inputSurface.css'), '.sak-input::-webkit-calendar-picker-indicator');
		expect(rule).toContain('display: block');
		expect(rule).toContain('cursor: pointer');
	});
});

describe('per-tone badge ring', () => {
	const css = source('Badge.svelte');
	for (const tone of ['neutral', 'info', 'success', 'warning', 'danger', 'accent', 'idle']) {
		it(`${tone} reads its own ring, then the shared one`, () => {
			expect(block(css, `.sak-badge-${tone}`)).toContain(
				`box-shadow: var(--sak-badge-${tone}-ring, var(--sak-badge-ring, none))`
			);
		});
	}

	it('muted keeps its edge as the default of its ring', () => {
		expect(block(css, '.sak-badge-muted')).toContain(
			'box-shadow: var(--sak-badge-muted-ring, inset 0 0 0 1px'
		);
	});
});

describe('RadioGroup', () => {
	it('stacks one option per row, on the inner body and not the fieldset', () => {
		const css = source('RadioGroup.svelte');
		expect(block(css, '.sak-radio-group-body')).toContain('grid-template-columns: 1fr');
		expect(block(css, '.sak-radio-group')).not.toContain('display: grid');
	});
});

describe('the red link', () => {
	it('reads its own tokens, falling back to the danger ink', () => {
		const css = source('Button.svelte');
		expect(block(css, '.sak-btn-link.sak-btn-tone-danger')).toContain(
			'var(--sak-link-danger-text, var(--sak-danger-text'
		);
		expect(block(css, '.sak-btn-link.sak-btn-underline')).toContain('text-decoration: underline');
	});
});
