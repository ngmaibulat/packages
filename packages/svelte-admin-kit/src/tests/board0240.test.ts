import { describe, expect, it } from 'vitest';
import { formatCountdown } from '../lib/data/countdown';
import { initials } from '../lib/data/PersonRow.svelte';
import { filterGroups, matchesWords } from '../lib/controls/palette';
import { moveIn } from '../lib/controls/roving';

describe('moveIn', () => {
	it('goes round in a row and in a column', () => {
		expect(moveIn('ArrowRight', 2, 3, 'row')).toBe(0);
		expect(moveIn('ArrowLeft', 0, 3, 'row')).toBe(2);
		expect(moveIn('ArrowDown', 0, 3, 'column')).toBe(1);
		expect(moveIn('ArrowDown', 0, 3, 'row')).toBeNull();
		expect(moveIn('ArrowRight', 0, 0, 'row')).toBeNull();
	});

	it('stays at the edges of a grid', () => {
		expect(moveIn('ArrowDown', 1, 8, 6)).toBe(7);
		expect(moveIn('ArrowDown', 4, 8, 6)).toBe(4);
		expect(moveIn('ArrowUp', 1, 8, 6)).toBe(1);
		expect(moveIn('End', 0, 8, 6)).toBe(7);
		expect(moveIn('Enter', 0, 8, 6)).toBeNull();
	});
});

describe('search in groups', () => {
	const groups = [
		{ key: 'last', label: 'Recent', repeats: true, items: [{ key: 'a', label: 'Gate' }] },
		{ key: 'bpmn', label: 'BPMN', items: [{ key: 'a', label: 'Gate', keywords: 'шлюз' }] },
		{ key: 'net', label: 'Network', items: [{ key: 'b', label: 'Счётчик' }] }
	];

	it('wants every word, in any order, and does not mind ё or accents', () => {
		expect(matchesWords('счетчик', 'Счётчик')).toBe(true);
		expect(matchesWords('cafe big', 'Big Café')).toBe(true);
		expect(matchesWords('big tea', 'Big Café')).toBe(false);
	});

	it('finds an item once, by its group and its other names too', () => {
		expect(filterGroups(groups, 'шлюз').map((g) => g.key)).toEqual(['bpmn']);
		expect(filterGroups(groups, 'network')[0].items[0].key).toBe('b');
		expect(filterGroups(groups, 'zzz')).toEqual([]);
		expect(filterGroups(groups, ' ')).toHaveLength(3);
	});
});

describe('formatCountdown', () => {
	it('counts a started second as a whole one', () => {
		expect(formatCountdown(278_000)).toBe('4:38');
		expect(formatCountdown(500)).toBe('0:01');
		expect(formatCountdown(-5)).toBe('0:00');
		expect(formatCountdown(4_325_000)).toBe('1:12:05');
	});
});

describe('initials', () => {
	it('takes two words at most', () => {
		expect(initials('анна сергеевна петрова')).toBe('АС');
		expect(initials('admin@lab.local')).toBe('AL');
		expect(initials('')).toBe('');
	});
});
