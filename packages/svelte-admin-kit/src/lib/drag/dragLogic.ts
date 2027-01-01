// The arithmetic of `dragItem`, without the DOM.

/** A press that moves less than this is a click. */
export const DRAG_THRESHOLD = 4;
/** So near the side of a scrolling area a drag scrolls it. */
export const DRAG_EDGE = 40;
/** The fastest step, in pixels per frame. */
export const DRAG_MAX_STEP = 18;

export function isDrag(dx: number, dy: number, threshold: number = DRAG_THRESHOLD): boolean {
	const distance = Math.hypot(dx, dy);
	return distance > 0 && distance >= threshold;
}

/**
 * How far to scroll in one frame when the pointer is at `at` and the area is
 * between `from` and `to`: 0 in the middle, faster nearer the side, and full
 * speed beyond it. A small area keeps a middle where nothing scrolls.
 */
export function edgeStep(at: number, from: number, to: number): number {
	const zone = Math.min(DRAG_EDGE, (to - from) / 3);
	if (zone <= 0) return 0;
	const speed = (depth: number) => Math.ceil(Math.min(1, depth / zone) * DRAG_MAX_STEP);
	if (at < from + zone) return -speed(from + zone - at);
	if (at > to - zone) return speed(at - (to - zone));
	return 0;
}

/**
 * How much larger an element is on the screen than in its layout: the zoom of the area it stands
 * in. A part of a pixel is no zoom, and an element without a layout size has none.
 */
export function pictureZoom(onScreen: number, inLayout: number | undefined): number {
	const zoom = inLayout ? onScreen / inLayout : 1;
	return Math.abs(zoom - 1) < 0.01 || !Number.isFinite(zoom) || zoom <= 0 ? 1 : zoom;
}
