/*
 * Where a floating panel goes, as arithmetic on rectangles: no DOM, so every
 * edge case is a plain test. `floating.ts` does the measuring.
 */

export type AnchorRect = { top: number; bottom: number; left: number; right: number };
export type Size = { width: number; height: number };

export type PlaceOptions = {
	/** Which edge of the anchor the panel lines up with, in reading direction. */
	align?: 'start' | 'end';
	/** Between the anchor and the panel. A point has no gap. */
	gap?: number;
	/** Kept free between the panel and the edge of the viewport. */
	margin?: number;
	rtl?: boolean;
};

export type Placement = { top: number; left: number; maxHeight: number };

/** Into [low, high]; `low` wins when the range is empty. */
function clamp(value: number, low: number, high: number): number {
	return Math.max(low, Math.min(value, high));
}

/**
 * `panel` is the panel's natural size, before any `maxHeight`. An anchor of zero
 * size is a point (a right-click): there is nothing to keep uncovered, so a panel
 * that fits on neither side slides over it instead of shrinking.
 */
export function placePanel(
	anchor: AnchorRect,
	panel: Size,
	viewport: Size,
	{ align = 'start', gap = 4, margin = 8, rtl = false }: PlaceOptions = {}
): Placement {
	const isPoint = anchor.top === anchor.bottom && anchor.left === anchor.right;
	const space = isPoint ? 0 : gap;
	const below = viewport.height - margin - (anchor.bottom + space);
	const above = anchor.top - space - margin;
	const whole = Math.max(0, viewport.height - 2 * margin);

	const flip = panel.height > below && above > below;
	const room = clamp(flip ? above : below, 0, whole);
	const maxHeight = isPoint && panel.height > room ? whole : room;
	const height = Math.min(panel.height, maxHeight);

	const top = flip ? anchor.top - space - height : anchor.bottom + space;
	const alignRight = (align === 'end') !== rtl;
	const left = alignRight ? anchor.right - panel.width : anchor.left;

	return {
		top: clamp(top, margin, viewport.height - margin - height),
		left: clamp(left, margin, viewport.width - margin - panel.width),
		maxHeight
	};
}
