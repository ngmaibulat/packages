import {
	defaultFilter,
	visibleResults,
	type MultiSelectFilter,
	type MultiSelectItem
} from '../overlay/multiSelect';

/*
 * The pure half of Combobox: which rows the list shows and which of them is
 * highlighted. Items and the default match are MultiSelectDialog's, so one list
 * of people serves both.
 */

export type ComboboxItem = MultiSelectItem;
export type ComboboxFilter = MultiSelectFilter;

/** `none`: the row that clears the value. It is no match, whatever was typed. */
export type ComboboxRow = { item: ComboboxItem; none: boolean };

/**
 * `items` with the chosen one in it. A value the list no longer carries (a
 * deactivated person) is still what the record holds, so it stays visible.
 */
export function withSelected(
	items: readonly ComboboxItem[],
	value: string,
	selectedLabel: string | undefined
): readonly ComboboxItem[] {
	if (!value || items.some((item) => item.id === value)) return items;
	return [{ id: value, label: selectedLabel || value }, ...items];
}

export function buildRows(
	items: readonly ComboboxItem[],
	query: string,
	{
		filter = defaultFilter,
		cap = 100,
		noneLabel
	}: { filter?: ComboboxFilter; cap?: number; noneLabel?: string } = {}
): { rows: ComboboxRow[]; hidden: number } {
	const { shown, hidden } = visibleResults(items, query, filter, cap);
	const rows = shown.map((item) => ({ item, none: false }));
	if (noneLabel !== undefined) rows.unshift({ item: { id: '', label: noneLabel }, none: true });
	return { rows, hidden };
}

/**
 * The row to highlight, or -1. Without a query it is the chosen one. With a query
 * it is the first match and never the "none" row above it: Enter after typing a
 * name must not clear the value.
 */
export function startRow(rows: readonly ComboboxRow[], query: string, value: string): number {
	const match = rows.findIndex((row) => !row.none && !row.item.disabled);
	if (query.trim()) return match;
	const chosen = rows.findIndex((row) => row.item.id === value);
	if (chosen !== -1) return chosen;
	return rows[0]?.none ? 0 : match;
}

/** The row a key moves to, or `null` for a key that does not move. Does not wrap. */
export function moveRow(key: string, ctrl: boolean, current: number, count: number): number | null {
	const to = {
		ArrowDown: current + 1,
		ArrowUp: current - 1,
		PageDown: current + 8,
		PageUp: current - 8,
		Home: ctrl ? 0 : null,
		End: ctrl ? count - 1 : null
	}[key];
	if (to === undefined || to === null || count === 0) return null;
	return Math.max(0, Math.min(to, count - 1));
}
