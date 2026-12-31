import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TEXT_COLOR_HEX, TEXT_COLORS } from '../../lib/richtext/textLook.js';
import { isWhole, moveFrame, moveHandle } from '../../lib/richtext/crop.js';

// 0.34.0

const css = readFileSync(new URL('../../lib/richtext/content.css', import.meta.url), 'utf8');
const channels = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const light = (rgb: number[]) => {
	const [r, g, b] = rgb.map((c) => {
		const v = c / 255;
		return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: number[], b: number[]) => {
	const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
	return (x! + 0.05) / (y! + 0.05);
};
const over = (rgb: number[], alpha: number, under: number[]) =>
	rgb.map((c, i) => c * alpha + under[i]! * (1 - alpha));

describe('colours of letters', () => {
	const DARK = [channels('#0f172a'), channels('#0b1220')];
	const tints = [
		[59, 130, 246],
		[245, 158, 11],
		[34, 197, 94],
		[239, 68, 68]
	];
	it.each(TEXT_COLORS)('%s can be read in both themes, on a callout too', (name) => {
		expect(css).toContain(`.rt-tc-${name} {\n\tcolor: ${TEXT_COLOR_HEX[name]};\n}`);
		const inDark = new RegExp(`\\.rt-dark \\.rt-tc-${name} \\{\\s*color: (#[0-9a-f]{6})`).exec(
			css
		)![1]!;
		for (const paper of ['#ffffff', '#f8fafc', '#eff6ff', '#fffbeb', '#f0fdf4', '#fef2f2'])
			expect(
				contrast(channels(TEXT_COLOR_HEX[name]), channels(paper)),
				paper
			).toBeGreaterThanOrEqual(4.5);
		for (const paper of [...DARK, ...tints.map((t) => over(t, 0.12, DARK[0]!))])
			expect(contrast(channels(inDark), paper), String(paper)).toBeGreaterThanOrEqual(4.5);
	});
});

describe('the frame of a crop', () => {
	const size = { w: 200, h: 100 };
	const all = { x: 0, y: 0, ...size };
	it('moves the edges of the handle only, inside the picture', () => {
		expect(moveHandle(all, 'nw', 20, 10, size)).toEqual({ x: 20, y: 10, w: 180, h: 90 });
		expect(moveHandle(all, 'e', -50, -50, size)).toEqual({ x: 0, y: 0, w: 150, h: 100 });
		expect(moveHandle(all, 'se', 50, 50, size)).toEqual(all);
	});
	it('never gets smaller than a picture', () => {
		expect(moveHandle(all, 'w', 999, 0, size)).toMatchObject({ x: 192, w: 8 });
		expect(moveHandle({ x: 0, y: 0, w: 5, h: 5 }, 'e', -4, 0, { w: 5, h: 5 }).w).toBe(5);
	});
	it('keeps its size when the whole of it moves', () => {
		const part = { x: 10, y: 10, w: 50, h: 50 };
		expect(moveFrame(part, 999, -999, size)).toEqual({ x: 150, y: 0, w: 50, h: 50 });
		expect([isWhole(part, size), isWhole(all, size)]).toEqual([false, true]);
	});
});
