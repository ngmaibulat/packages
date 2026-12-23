/** What a pager says and where its two controls lead. Pages count from 1. */
export type PageRange = {
	/** The first and last row shown, counted from 1; both 0 when the page has no rows. */
	from: number;
	to: number;
	/** The last page there is; 1 when there are no rows. */
	last: number;
	/** The pages before and after, or `null` at an end. */
	previous: number | null;
	next: number | null;
};

/**
 * A page past the end has no rows, and its "previous" is the last page that has
 * some: that is the way back after the rows were deleted or filtered away.
 */
export function pageRange(page: number, pageSize: number, total: number): PageRange {
	const size = Math.max(1, Math.floor(pageSize) || 1);
	const rows = Math.max(0, Math.floor(total) || 0);
	const current = Math.max(1, Math.floor(page) || 1);
	const last = Math.max(1, Math.ceil(rows / size));
	const empty = rows === 0 || current > last;
	return {
		from: empty ? 0 : (current - 1) * size + 1,
		to: empty ? 0 : Math.min(current * size, rows),
		last,
		previous: current > last ? last : current > 1 ? current - 1 : null,
		next: current < last ? current + 1 : null
	};
}
