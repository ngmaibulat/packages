// The frame of a picture that is cropped, in points of the picture itself.

export type Frame = { x: number; y: number; w: number; h: number };
export type Size = { w: number; h: number };

/** Which edges a handle moves: `n` the upper one, `se` the lower and the right one. */
export const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
export type Handle = (typeof HANDLES)[number];

/** Less than this is no picture. */
export const CROP_MIN = 8;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The frame after one of its handles has moved by so many points. */
export function moveHandle(
	frame: Frame,
	handle: Handle,
	dx: number,
	dy: number,
	size: Size
): Frame {
	let [left, top, right, bottom] = [frame.x, frame.y, frame.x + frame.w, frame.y + frame.h];
	const [minW, minH] = [Math.min(CROP_MIN, size.w), Math.min(CROP_MIN, size.h)];
	if (handle.includes('w')) left = clamp(Math.round(left + dx), 0, right - minW);
	if (handle.includes('e')) right = clamp(Math.round(right + dx), left + minW, size.w);
	if (handle.includes('n')) top = clamp(Math.round(top + dy), 0, bottom - minH);
	if (handle.includes('s')) bottom = clamp(Math.round(bottom + dy), top + minH, size.h);
	return { x: left, y: top, w: right - left, h: bottom - top };
}

/** The whole frame moves and keeps its size. */
export const moveFrame = (frame: Frame, dx: number, dy: number, size: Size): Frame => ({
	...frame,
	x: clamp(Math.round(frame.x + dx), 0, size.w - frame.w),
	y: clamp(Math.round(frame.y + dy), 0, size.h - frame.h)
});

export const isWhole = (frame: Frame, size: Size): boolean =>
	frame.w === size.w && frame.h === size.h;

/** Types that a browser can write again. A GIF would lose its movement. */
export const CROP_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * The part inside the frame as a new file. What was cut off is not in it, and neither is what a
 * camera writes into a file, such as the place where a photo was taken.
 */
export async function cropped(picture: ImageBitmap, type: string, frame: Frame): Promise<File> {
	const canvas = document.createElement('canvas');
	canvas.width = frame.w;
	canvas.height = frame.h;
	canvas
		.getContext('2d')!
		.drawImage(picture, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
	const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.92));
	if (!blob) throw new Error('The browser could not write the picture');
	// A browser that cannot write this type gives a PNG.
	return new File([blob], `picture.${blob.type.split('/')[1]}`, { type: blob.type });
}
