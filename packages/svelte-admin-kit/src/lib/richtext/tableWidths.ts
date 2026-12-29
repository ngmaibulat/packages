// The widths of a table's columns, as shares of the table. They are stored in
// `colwidth`, which every cell has, as whole numbers that add up to TOTAL. The
// attribute was made for pixels; a table that came with pixels (from Word, from a
// web page) works too, because only the proportions count. No DOM and no tiptap:
// a server that draws the text (PDF, Word) reads the same shares.

const TOTAL = 1000;
/** A column stays wide enough to put the cursor in it. */
export const MIN_SHARE = 5;

type Cell = { attrs?: { colspan?: unknown; colwidth?: unknown } | null };

const share = (value: number) => Math.round(value * 10) / 10;

/**
 * Percent for each column, or null when the table has no widths. The first row is
 * enough: its cells cover every column, and a merged cell has one number for each
 * column it covers. A column without a number (it was added later) gets the average.
 */
export function columnShares(firstRow: readonly Cell[]): number[] | null {
	const widths = firstRow.flatMap(({ attrs }) => {
		const span = Math.max(1, Math.min(100, Number(attrs?.colspan) || 1));
		const own = Array.isArray(attrs?.colwidth) ? (attrs.colwidth as unknown[]) : [];
		return Array.from({ length: span }, (_, i) => Math.max(0, Number(own[i]) || 0));
	});
	const known = widths.filter((w) => w > 0);
	if (known.length === 0) return null;
	const average = known.reduce((a, b) => a + b, 0) / known.length;
	const all = widths.map((w) => w || average);
	const total = all.reduce((a, b) => a + b, 0);
	return all.map((w) => share((w / total) * 100));
}

/** What `colwidth` stores for these shares. */
export const storedWidths = (shares: readonly number[]): number[] => {
	const total = shares.reduce((a, b) => a + b, 0);
	return shares.map((s) => Math.max(1, Math.round((s / total) * TOTAL)));
};

const least = (count: number) => Math.min(MIN_SHARE, 100 / count / 2);

/** One column gets `percent`; the others keep their proportions in what is left. */
export function withShare(shares: readonly number[], column: number, percent: number): number[] {
	const min = least(shares.length);
	const wanted = Math.min(100 - min * (shares.length - 1), Math.max(min, percent));
	const rest = shares.reduce((sum, s, i) => (i === column ? sum : sum + s), 0);
	if (shares.length < 2 || rest <= 0) return [...shares];
	// Nobody below the least width: those take it, the others share the remainder.
	let free = 100 - wanted;
	let open = shares.map((s, i) => ({ s, i })).filter(({ i }) => i !== column);
	const out = shares.map(() => 0);
	out[column] = wanted;
	for (;;) {
		const sum = open.reduce((a, { s }) => a + s, 0);
		const small = open.filter(({ s }) => (s / sum) * free < min);
		if (small.length === 0) {
			for (const { s, i } of open) out[i] = (s / sum) * free;
			return out;
		}
		for (const { i } of small) out[i] = min;
		free -= min * small.length;
		open = open.filter((x) => !small.includes(x));
	}
}

/** Move the edge between `column` and the next one by `percent` of the table. */
export function moveEdge(shares: readonly number[], column: number, percent: number): number[] {
	const min = least(shares.length);
	const both = shares[column]! + shares[column + 1]!;
	const left = Math.min(both - min, Math.max(min, shares[column]! + percent));
	return shares.map((s, i) => (i === column ? left : i === column + 1 ? both - left : s));
}
