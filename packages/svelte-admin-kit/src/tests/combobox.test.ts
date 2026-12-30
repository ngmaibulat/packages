import type { Component } from 'svelte';
import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import CheckboxDropdown from '../lib/controls/CheckboxDropdown.svelte';
import Combobox from '../lib/controls/Combobox.svelte';
import { buildRows, moveRow, startRow, withSelected } from '../lib/controls/combobox';
import { createRawSnippet } from 'svelte';

const people = [
	{ id: '1', label: 'Ann', disabled: true },
	{ id: '2', label: 'Anton' },
	{ id: '3', label: 'Boris', sublabel: 'anchor desk' }
];
const ids = (rows: { item: { id: string } }[]) => rows.map((row) => row.item.id);

describe('combobox rows', () => {
	it('keeps the "none" row first, whatever is typed', () => {
		expect(ids(buildRows(people, 'an', { noneLabel: '–' }).rows)).toEqual(['', '1', '2', '3']);
		expect(ids(buildRows(people, 'zzz', { noneLabel: '–' }).rows)).toEqual(['']);
	});

	it('draws at most `cap` matches and counts the rest', () => {
		const many = Array.from({ length: 1000 }, (_, i) => ({ id: `${i}`, label: `Item ${i}` }));
		const { rows, hidden } = buildRows(many, 'item');
		expect([rows.length, hidden]).toEqual([100, 900]);
	});

	it('lists a value the items no longer carry', () => {
		expect(withSelected(people, '9', 'Gone')[0]).toEqual({ id: '9', label: 'Gone' });
		expect(withSelected(people, '9', undefined)[0].label).toBe('9');
		expect(withSelected(people, '2', 'x')).toBe(people);
		expect(withSelected(people, '', 'x')).toBe(people);
	});

	it('highlights the first match after typing, never "none" or a disabled row', () => {
		const typed = buildRows(people, 'an', { noneLabel: '–' }).rows;
		expect(startRow(typed, 'an', '')).toBe(2);
		expect(startRow(buildRows(people, 'zzz', { noneLabel: '–' }).rows, 'zzz', '')).toBe(-1);
		const all = buildRows(people, '', { noneLabel: '–' }).rows;
		expect(startRow(all, '', '3')).toBe(3);
		expect(startRow(all, '', '')).toBe(0);
		expect(startRow(buildRows(people, '').rows, '', '')).toBe(1);
	});

	it('moves without wrapping, and leaves Home and End to the text', () => {
		expect(moveRow('ArrowDown', false, 2, 3)).toBe(2);
		expect(moveRow('ArrowUp', false, 0, 3)).toBe(0);
		expect(moveRow('ArrowDown', false, -1, 3)).toBe(0);
		expect(moveRow('PageDown', false, 0, 20)).toBe(8);
		expect(moveRow('Home', false, 2, 3)).toBeNull();
		expect(moveRow('End', true, 0, 3)).toBe(2);
		expect(moveRow('ArrowDown', false, 0, 0)).toBeNull();
	});
});

// A generic component handed over as a value takes its widest type.
const One = Combobox as unknown as Component<Record<string, unknown>>;

describe('server markup', () => {
	it('Combobox names its button by label and value', () => {
		const { body } = render(One, {
			props: {
				label: 'Owner',
				value: '9',
				selectedLabel: 'Gone',
				items: people,
				name: 'owner',
				searchLabel: 'Search',
				emptyLabel: 'None'
			}
		});
		expect(body).toContain('aria-label="Owner: Gone"');
		expect(body).toMatch(/<input[^>]*name="owner"[^>]*value="9"/);
	});

	it('Combobox inside another Field takes its description and error', () => {
		const { body } = render(One, {
			props: {
				items: people,
				searchLabel: 'Search',
				emptyLabel: 'None',
				'aria-describedby': 'outer-error',
				'aria-invalid': true
			}
		});
		expect(body).toMatch(/<button[^>]*aria-describedby="outer-error"/);
		expect(body).toMatch(/<button[^>]*aria-invalid="true"/);
	});

	it('CheckboxDropdown works before JavaScript: a plain <details>', () => {
		const { body } = render(CheckboxDropdown, {
			props: {
				label: 'State',
				summary: 'All',
				children: createRawSnippet(() => ({ render: () => '<i>boxes</i>' }))
			}
		});
		expect(body).toMatch(/<details[^>]*>\s*<summary/);
		expect(body).toContain('<i>boxes</i>');
		expect(body).not.toContain('popover');
	});
});
