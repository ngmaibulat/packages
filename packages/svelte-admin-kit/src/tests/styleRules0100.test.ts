import { describe, expect, it } from 'vitest';

/* CSS facts from 0.10.0, asserted against the sources (see styleRules090). */
const SOURCES = import.meta.glob(
	['../lib/layout/Stepper.svelte', '../lib/controls/Button.svelte'],
	{
		query: '?raw',
		import: 'default',
		eager: true
	}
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

describe('Stepper orientation="vertical"', () => {
	const css = source('Stepper.svelte');

	it('is a column outside any media query', () => {
		const at = css.indexOf(".sak-steps[data-orientation='vertical'] {");
		expect(at).toBeGreaterThan(-1);
		expect(at).toBeLessThan(css.indexOf('@media'));
		expect(block(css, ".sak-steps[data-orientation='vertical']")).toContain(
			'flex-direction: column'
		);
	});

	it('gives the separator a fixed height, as the narrow-screen rule does', () => {
		expect(block(css, ".sak-steps[data-orientation='vertical'] .sak-step-sep")).toContain(
			'height: 1.1rem'
		);
	});
});

describe('Button appearance="toggle"', () => {
	it('draws the pressed state from aria-pressed, in the selection colours', () => {
		const css = source('Button.svelte');
		expect(css).toContain(".sak-btn-fill-toggle[aria-pressed='true']");
		const pressed = css.slice(css.indexOf(".sak-btn-fill-toggle[aria-pressed='true']"));
		expect(pressed.slice(0, pressed.indexOf('}'))).toContain('var(--sak-selected-bg');
	});
});
