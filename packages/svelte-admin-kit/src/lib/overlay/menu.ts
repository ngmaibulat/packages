import type { Snippet } from 'svelte';

/* The pure half of Menu and ContextMenu: grouping and moving between items. */

export type MenuItem = {
	key: string;
	label: string;
	icon?: Snippet;
	tone?: 'default' | 'danger';
	disabled?: boolean;
	/** The keys that do the same, at the end of the line: only shown, the page listens to them. */
	shortcut?: string;
	/** A class of the label, for a menu whose lines show the look that they set. */
	labelClass?: string;
	/** Shown under the label, and read with it. */
	hint?: string;
	/** Why the item cannot be used now. Disables it, and is shown in place of `hint`. */
	disabledReason?: string;
	/** Set (true or false) on items that are choices: the current view, the current sort. */
	checked?: boolean;
	/** A line above this item. */
	separator?: boolean;
	/** A caption above this item, naming it and the items up to the next line or caption. */
	heading?: string;
	/** Makes the item a link. `onselect` is not called for it. */
	href?: string;
};

export type MenuGroup = { heading?: string; separator: boolean; items: MenuItem[] };

/** A new group starts at every line and every caption. */
export function groupItems(items: readonly MenuItem[]): MenuGroup[] {
	const groups: MenuGroup[] = [];
	for (const item of items) {
		const last = groups.at(-1);
		if (last && !item.separator && item.heading === undefined) last.items.push(item);
		else {
			groups.push({ heading: item.heading, separator: Boolean(item.separator), items: [item] });
		}
	}
	return groups;
}

/** The item an arrow key, Home or End moves to; `null` for any other key. */
export function moveTo(key: string, current: number, count: number): number | null {
	if (count === 0) return null;
	switch (key) {
		case 'ArrowDown':
			return (current + 1) % count;
		case 'ArrowUp':
			return current <= 0 ? count - 1 : current - 1;
		case 'Home':
			return 0;
		case 'End':
			return count - 1;
		default:
			return null;
	}
}

/**
 * The item typing jumps to, or -1. One letter, also when repeated, moves on to the
 * next item that starts with it; more letters may stay on the current one.
 */
export function findTyped(labels: readonly string[], current: number, typed: string): number {
	const text = typed.toLocaleLowerCase();
	const repeated = [...text].every((char) => char === text[0]);
	const wanted = repeated ? text.slice(0, 1) : text;
	const start = repeated ? current + 1 : Math.max(current, 0);
	for (let i = 0; i < labels.length; i++) {
		const at = (start + i) % labels.length;
		if (labels[at].trim().toLocaleLowerCase().startsWith(wanted)) return at;
	}
	return -1;
}
