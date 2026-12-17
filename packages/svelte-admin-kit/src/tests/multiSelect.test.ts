import { describe, expect, it } from 'vitest';
import {
	addAll,
	defaultFilter,
	selectedItems,
	toggleId,
	visibleResults,
	type MultiSelectItem
} from '../lib/overlay/multiSelect';

const people: MultiSelectItem[] = [
	{ id: 'a', label: 'Анна Петрова', sublabel: 'anna@lab' },
	{ id: 'b', label: 'Boris Ivanov', sublabel: 'boris@lab' },
	{ id: 'c', label: 'Clara', sublabel: 'clara@lab', disabled: true }
];

describe('defaultFilter', () => {
	it('matches label or sublabel, case-insensitively; blank matches all', () => {
		expect(defaultFilter(people[0], 'АННА')).toBe(true);
		expect(defaultFilter(people[1], 'BORIS@')).toBe(true);
		expect(defaultFilter(people[1], 'clara')).toBe(false);
		expect(defaultFilter(people[2], '  ')).toBe(true);
	});
});

describe('visibleResults', () => {
	it('caps what is drawn and says how many were left out', () => {
		const many = Array.from({ length: 250 }, (_, i) => ({ id: String(i), label: `User ${i}` }));
		const r = visibleResults(many, 'user', undefined, 100);
		expect(r.shown).toHaveLength(100);
		expect(r.hidden).toBe(150);
		expect(visibleResults(many, 'User 249').hidden).toBe(0);
	});

	it('takes a custom filter', () => {
		const r = visibleResults(people, 'x', (item) => item.id === 'b');
		expect(r.shown.map((i) => i.id)).toEqual(['b']);
	});
});

describe('selectedItems', () => {
	it('keeps the choice order and an id no item knows', () => {
		expect(selectedItems(people, ['b', 'gone', 'a']).map((i) => i.label)).toEqual([
			'Boris Ivanov',
			'gone',
			'Анна Петрова'
		]);
	});
});

describe('toggleId / addAll', () => {
	it('adds at the end, removes in place, never moves a disabled item', () => {
		expect(toggleId(['a'], people[1])).toEqual(['a', 'b']);
		expect(toggleId(['a', 'b'], people[0])).toEqual(['b']);
		expect(toggleId(['c'], people[2])).toEqual(['c']);
		expect(toggleId([], people[2])).toEqual([]);
	});

	it('adds every enabled result once', () => {
		expect(addAll(['b'], people)).toEqual(['b', 'a']);
	});
});
