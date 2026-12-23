import { describe, expect, it } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import DataTable from '../lib/data/DataTable.svelte';

// 0.15.0: `loading` with rows already on screen used to change nothing at all.

const base = {
	columns: [{ key: 'a', label: 'A' }],
	row: createRawSnippet(() => ({ render: () => '<tr><td>x</td></tr>' })),
	card: createRawSnippet(() => ({ render: () => '<li>x</li>' }))
};

const draw = (props: object) => render(DataTable, { props: { ...base, ...props } as never }).body;

describe('DataTable loading', () => {
	it('marks the table and the card list busy, and dims rows already there', () => {
		const html = draw({ rows: [1], loading: true });
		expect(html).toMatch(/<table[^>]*aria-busy="true"/);
		expect(html).toMatch(/<ul[^>]*aria-busy="true"/);
		expect(html.match(/sak-rows-stale/g)).toHaveLength(2);
	});

	it('dims nothing when there are no rows yet', () => {
		const html = draw({ rows: [], loading: true, loadingMessage: 'Loading' });
		expect(html).toContain('aria-busy="true"');
		expect(html).not.toContain('sak-rows-stale');
	});

	it('is not busy otherwise', () => {
		const html = draw({ rows: [1] });
		expect(html).not.toContain('aria-busy');
		expect(html).not.toContain('sak-rows-stale');
	});
});
