/** The caller picks it: where "full" becomes a warning is not for the kit to know. */
export type BarTone = 'primary' | 'success' | 'warning' | 'danger';

/** How much of the track is filled, from 0 to 100. */
export function barPercent(value: number, min: number, max: number): number {
	if (!(max > min) || !Number.isFinite(value)) return 0;
	return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
}
