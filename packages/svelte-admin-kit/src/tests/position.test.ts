import { describe, expect, it } from 'vitest';
import { placePanel } from '../lib/overlay/position';

const viewport = { width: 1000, height: 600 };
const panel = { width: 200, height: 150 };
const anchor = (left: number, top: number, width = 80, height = 30) => ({
	left,
	top,
	right: left + width,
	bottom: top + height
});
const point = (x: number, y: number) => anchor(x, y, 0, 0);

describe('placePanel', () => {
	it('opens below, lined up with the start or the end', () => {
		expect(placePanel(anchor(300, 100), panel, viewport)).toEqual({
			top: 134,
			left: 300,
			maxHeight: 458
		});
		expect(placePanel(anchor(300, 100), panel, viewport, { align: 'end' }).left).toBe(180);
	});

	it('mirrors in a right-to-left page', () => {
		const at = anchor(300, 100);
		expect(placePanel(at, panel, viewport, { rtl: true }).left).toBe(180);
		expect(placePanel(at, panel, viewport, { rtl: true, align: 'end' }).left).toBe(300);
	});

	it('flips above only when that side has more room', () => {
		expect(placePanel(anchor(300, 500), panel, viewport).top).toBe(346);
		const low = { width: 1000, height: 200 };
		// 200 px high: 8 + 30 above, 118 below. Neither fits; below is bigger.
		const at = placePanel(anchor(300, 40), panel, low);
		expect(at).toMatchObject({ top: 74, maxHeight: 118 });
	});

	it('goes above when asked, and below when only that has the room', () => {
		const above = { placement: 'above' } as const;
		expect(placePanel(anchor(300, 300), panel, viewport, above).top).toBe(146);
		expect(placePanel(anchor(300, 100), panel, viewport, above).top).toBe(134);
	});

	it('covers the anchor, and still stays in the window', () => {
		const over = { placement: 'over' } as const;
		expect(placePanel(anchor(300, 100), panel, viewport, over)).toEqual({
			top: 100,
			left: 300,
			maxHeight: 584
		});
		expect(placePanel(anchor(950, 580), panel, viewport, over)).toMatchObject({
			top: 442,
			left: 792
		});
	});

	it('stays 8 px inside every edge', () => {
		expect(placePanel(anchor(-50, 100), panel, viewport).left).toBe(8);
		expect(placePanel(anchor(950, 100), panel, viewport).left).toBe(792);
		expect(placePanel(anchor(300, -200), panel, viewport).top).toBe(8);
		expect(placePanel(anchor(300, 900), panel, viewport).top).toBe(442);
		// Wider than the screen: the start of the panel is the part to keep.
		expect(placePanel(anchor(300, 100), { width: 2000, height: 10 }, viewport).left).toBe(8);
	});

	it('limits a panel taller than the screen', () => {
		const tall = { width: 200, height: 5000 };
		const below = placePanel(anchor(300, 100), tall, viewport);
		expect(below).toMatchObject({ top: 134, maxHeight: 458 });
		const above = placePanel(anchor(300, 400), tall, viewport);
		expect(above).toMatchObject({ top: 8, maxHeight: 388 });
	});

	it('puts a panel at a point, and slides it when neither side fits', () => {
		expect(placePanel(point(300, 100), panel, viewport)).toMatchObject({ top: 100, left: 300 });
		expect(placePanel(point(300, 590), panel, viewport).top).toBe(440);
		const tall = { width: 200, height: 500 };
		expect(placePanel(point(300, 300), tall, viewport)).toMatchObject({ top: 92, maxHeight: 584 });
	});
});
