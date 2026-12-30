export type DateRangePreset = { label: string; from: string; to: string };

/**
 * A whole day as `YYYY-MM-DD`, or nothing. A date field reports every valid state while the year is
 * typed, so 0002 and 0020 arrive on the way to 2026: they are not yet a day somebody means.
 */
export function isDay(value: string): boolean {
	return value === '' || /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value);
}

/** What is wrong with a pair; each side may be empty. */
export function rangeState(from: string, to: string): 'ok' | 'unfinished' | 'order' {
	if (!isDay(from) || !isDay(to)) return 'unfinished';
	return from && to && to < from ? 'order' : 'ok';
}
