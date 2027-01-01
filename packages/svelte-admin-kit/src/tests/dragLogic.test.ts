import { describe, expect, it } from 'vitest';
import { DRAG_MAX_STEP, edgeStep, isDrag, pictureZoom } from '../lib/drag/dragLogic';

describe('isDrag', () => {
	it('is a click below 4 px and a drag from there', () => {
		expect(isDrag(3, 0)).toBe(false);
		expect(isDrag(2, 3)).toBe(false);
		expect(isDrag(5, 0)).toBe(true);
		expect(isDrag(0, -4)).toBe(true);
	});

	it('with threshold 0 needs only a movement', () => {
		expect(isDrag(0, 0, 0)).toBe(false);
		expect(isDrag(1, 0, 0)).toBe(true);
	});
});

describe('edgeStep', () => {
	it('is 0 in the middle, and grows towards each side', () => {
		expect(edgeStep(200, 0, 400)).toBe(0);
		expect(edgeStep(35, 0, 400)).toBeLessThan(0);
		expect(edgeStep(5, 0, 400)).toBeLessThan(edgeStep(35, 0, 400));
		expect(edgeStep(365, 0, 400)).toBeGreaterThan(0);
		expect(edgeStep(395, 0, 400)).toBeGreaterThan(edgeStep(365, 0, 400));
	});

	it('has a highest speed outside the area', () => {
		expect(edgeStep(-500, 0, 400)).toBe(-DRAG_MAX_STEP);
		expect(edgeStep(900, 0, 400)).toBe(DRAG_MAX_STEP);
	});

	it('keeps a quiet middle in a small area, and ignores an empty one', () => {
		expect(edgeStep(30, 0, 60)).toBe(0);
		expect(edgeStep(5, 10, 10)).toBe(0);
	});
});

describe('pictureZoom', () => {
	it('is the size on the screen against the size of the layout', () => {
		expect(pictureZoom(100, 200)).toBe(0.5);
		expect(pictureZoom(300, 200)).toBe(1.5);
	});

	it('is 1 for a part of a pixel, and for an element without a size', () => {
		expect(pictureZoom(200.4, 200)).toBe(1);
		expect(pictureZoom(200, 0)).toBe(1);
		expect(pictureZoom(200, undefined)).toBe(1);
		expect(pictureZoom(0, 200)).toBe(1);
	});
});
