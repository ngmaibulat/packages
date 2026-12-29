import { describe, expect, it } from 'vitest';
import {
	columnShares,
	MIN_SHARE,
	moveEdge,
	storedWidths,
	withShare
} from '../../lib/richtext/tableWidths.js';

const cell = (colwidth: number[] | null, colspan = 1) => ({ attrs: { colwidth, colspan } });
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

describe('the widths of columns', () => {
	it('none, unless a cell has one', () => {
		expect(columnShares([cell(null), cell(null)])).toBeNull();
		expect(columnShares([{ attrs: null }, {}])).toBeNull();
		expect(columnShares([])).toBeNull();
	});

	it('are proportions, whatever the unit', () => {
		expect(columnShares([cell([500]), cell([500])])).toEqual([50, 50]);
		expect(columnShares([cell([64]), cell([192])])).toEqual([25, 75]);
	});

	it('cover merged cells, and a column that was added later gets the average', () => {
		expect(columnShares([cell([100, 300], 2), cell([400])])).toEqual([12.5, 37.5, 50]);
		expect(columnShares([cell([100]), cell(null), cell([100])])).toEqual([33.3, 33.3, 33.3]);
		expect(columnShares([cell([100, 0], 2)])).toEqual([50, 50]);
	});

	it('come back from what is stored', () => {
		const stored = storedWidths([20, 30, 50]);
		expect(stored).toEqual([200, 300, 500]);
		expect(columnShares(stored.map((w) => cell([w])))).toEqual([20, 30, 50]);
	});

	it('one column by number: the others keep their proportions', () => {
		expect(withShare([25, 25, 50], 2, 20)).toEqual([40, 40, 20]);
	});

	it('never lose a column, and always make a whole', () => {
		for (const [shares, column, percent] of [
			[[25, 25, 50], 0, 100],
			[[5, 5, 90], 2, 95],
			[[98, 1, 1], 0, 50],
			[[50, 50], 0, -3],
			[Array(30).fill(100 / 30), 3, 90]
		] as [number[], number, number][]) {
			const next = withShare(shares, column, percent);
			expect(sum(next)).toBeCloseTo(100);
			expect(Math.min(...next)).toBeGreaterThanOrEqual(
				Math.min(MIN_SHARE, 50 / shares.length) - 1e-9
			);
		}
		expect(withShare([100], 0, 40)).toEqual([100]);
	});

	it('an edge changes only its two columns', () => {
		expect(moveEdge([40, 40, 20], 0, 10)).toEqual([50, 30, 20]);
		expect(moveEdge([40, 40, 20], 0, 90)).toEqual([75, 5, 20]);
		expect(moveEdge([40, 40, 20], 1, -90)).toEqual([40, 5, 55]);
	});
});
