import { describe, expect, it } from 'vitest';
import { findTyped, groupItems, moveTo } from '../lib/overlay/menu';

describe('menu', () => {
	it('starts a group at a line and at a heading', () => {
		const item = (key: string, more = {}) => ({ key, label: key, ...more });
		const groups = groupItems([
			item('a', { heading: 'A' }),
			item('b'),
			item('c', { separator: true }),
			item('d', { heading: 'D' })
		]);
		expect(groups.map((g) => [g.heading, g.separator, g.items.map((i) => i.key).join('')])).toEqual(
			[
				['A', false, 'ab'],
				[undefined, true, 'c'],
				['D', false, 'd']
			]
		);
	});

	it('wraps around', () => {
		expect(moveTo('ArrowDown', 2, 3)).toBe(0);
		expect(moveTo('ArrowUp', 0, 3)).toBe(2);
		expect(moveTo('ArrowUp', -1, 3)).toBe(2);
		expect(moveTo('ArrowDown', -1, 3)).toBe(0);
		expect(moveTo('End', 0, 3)).toBe(2);
		expect(moveTo('x', 0, 3)).toBeNull();
		expect(moveTo('Home', 0, 0)).toBeNull();
	});

	it('jumps to what is typed', () => {
		const labels = ['Copy', 'Cut', 'Close', 'Paste'];
		expect(findTyped(labels, 0, 'c')).toBe(1);
		expect(findTyped(labels, 1, 'cc')).toBe(2);
		expect(findTyped(labels, 2, 'c')).toBe(0);
		expect(findTyped(labels, 1, 'cl')).toBe(2);
		expect(findTyped(labels, 0, 'CO')).toBe(0);
		expect(findTyped(labels, 0, 'z')).toBe(-1);
	});
});
