/*
 * The pure half of MultiSelectDialog: which items a query shows, how many of
 * them are drawn, and the draft selection's moves. Kept out of the component so
 * it is tested without a DOM (the package's tests run in node).
 */

export type MultiSelectItem = {
	id: string;
	label: string;
	sublabel?: string;
	/** Shown but not toggleable (e.g. a member who must stay). */
	disabled?: boolean;
	/** A short note beside the label, e.g. "inactive". */
	badge?: string;
};

export type MultiSelectFilter = (item: MultiSelectItem, query: string) => boolean;

/** Case-insensitive substring match on the label and the sublabel. */
export const defaultFilter: MultiSelectFilter = (item, query) => {
	const q = query.trim().toLocaleLowerCase();
	if (!q) return true;
	return (
		item.label.toLocaleLowerCase().includes(q) ||
		(item.sublabel ?? '').toLocaleLowerCase().includes(q)
	);
};

/**
 * The results column: every match, but at most `cap` of them drawn — a
 * thousand-row directory must not become a thousand-row DOM. `hidden` is how
 * many matches were left out, so the dialog can ask for a narrower query.
 */
export function visibleResults(
	items: readonly MultiSelectItem[],
	query: string,
	filter: MultiSelectFilter = defaultFilter,
	cap = 100
): { shown: MultiSelectItem[]; hidden: number } {
	const matches = items.filter((item) => filter(item, query));
	return { shown: matches.slice(0, cap), hidden: Math.max(0, matches.length - cap) };
}

/**
 * The selected column, in the order the ids were chosen. An id with no item
 * (an account since removed) still appears, labelled with its id, so applying
 * the dialog can never silently drop it.
 */
export function selectedItems(
	items: readonly MultiSelectItem[],
	selected: readonly string[]
): MultiSelectItem[] {
	const byId = new Map(items.map((item) => [item.id, item]));
	return selected.map((id) => byId.get(id) ?? { id, label: id });
}

/** Toggle one id in a draft, keeping the choice order. A disabled item never moves. */
export function toggleId(draft: readonly string[], item: MultiSelectItem): string[] {
	if (item.disabled) return [...draft];
	return draft.includes(item.id) ? draft.filter((id) => id !== item.id) : [...draft, item.id];
}

/** Add every shown, enabled item not yet chosen ("select all results"). */
export function addAll(draft: readonly string[], shown: readonly MultiSelectItem[]): string[] {
	const have = new Set(draft);
	return [...draft, ...shown.filter((i) => !i.disabled && !have.has(i.id)).map((i) => i.id)];
}
