/** "4:38", and "1:12:05" from an hour on. A part of a second counts as a whole one. */
export function formatCountdown(ms: number): string {
	const all = Math.max(0, Math.ceil(ms / 1000));
	const two = (n: number) => String(n).padStart(2, '0');
	const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
	return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
