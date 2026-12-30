/**
 * Where an arrow key goes in a row, a column or a grid of `columns`; `null` for any other key.
 * In a row the ends meet. In a grid they do not: "down" from the last line stays.
 */
export function moveIn(
	key: string,
	current: number,
	count: number,
	shape: 'row' | 'column' | number
): number | null {
	if (count === 0) return null;
	if (key === 'Home') return 0;
	if (key === 'End') return count - 1;
	if (typeof shape === 'number') {
		const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -shape, ArrowDown: shape }[key];
		if (step === undefined) return null;
		const next = current + step;
		return next < 0 || next >= count ? current : next;
	}
	const [back, on] = shape === 'row' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
	if (key === back) return (current - 1 + count) % count;
	if (key === on) return (current + 1) % count;
	return null;
}
