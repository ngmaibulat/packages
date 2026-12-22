import { describe, expect, it } from 'vitest';

/* CSS facts from 0.13.1, asserted against the sources (see styleRules090). */
const SOURCES = import.meta.glob('../lib/{controls,layout}/*.svelte', {
	query: '?raw',
	import: 'default',
	eager: true
}) as Record<string, string>;

function block(name: string, selector: string): string {
	const entry = Object.entries(SOURCES).find(([path]) => path.endsWith(`/${name}.svelte`));
	expect(entry, `missing ${name}`).toBeDefined();
	const css = entry![1].slice(entry![1].indexOf('<style>')).replace(/\/\*[\s\S]*?\*\//g, '');
	const start = css.indexOf(`\t${selector} {`);
	expect(start, `no rule for ${selector}`).toBeGreaterThan(-1);
	return css.slice(start, css.indexOf('}', start));
}

describe('a long word in a field text or a page title wraps', () => {
	it.each([
		['Field', '.sak-field-label'],
		['Field', '.sak-field-help'],
		['Field', '.sak-field-error'],
		['Checkbox', '.sak-check-label'],
		['Checkbox', '.sak-check-help'],
		['Radio', '.sak-radio-label'],
		['Radio', '.sak-radio-help'],
		['CheckboxGroup', '.sak-check-group-legend'],
		['CheckboxGroup', '.sak-check-group-help'],
		['RadioGroup', '.sak-radio-group-legend'],
		// One rule for help and error.
		['RadioGroup', '.sak-radio-group-error'],
		['PageHeader', '.sak-page-title'],
		['PageHeader', '.sak-page-subtitle']
	])('%s %s', (name, selector) => {
		expect(block(name, selector)).toContain('overflow-wrap: anywhere');
	});
});
