// A tree in which folders and items stand in one common order: the children of a folder, one step up
// or down, and the place between two rows that a pointer means. Pure. A place is always "after this
// row" and never a number: a list that leaves rows out for a reader cannot know the number.

import type { FolderLike } from './folderTree.js';

/** One row of the order. */
export type PlaceRow = { kind: 'folder'; id: string } | { kind: 'item'; id: string };
/** In this folder (`null`: the root) after this row (`null`: as the first). */
export type TreePlace = { folderId: string | null; after: PlaceRow | null };

export type MixedChild<F, I> =
	{ kind: 'folder'; id: string; folder: F } | { kind: 'item'; id: string; item: I };

/**
 * The children of each folder (`null`: the root), folders and items together by `position`. At the
 * same position a folder comes first, and two of a kind keep the order of the list. An item without
 * a position stands at the end; one whose folder is unknown lies in the root.
 */
export function mixedChildren<
	F extends FolderLike,
	I extends { id: string; folderId: string | null; position?: number }
>(folders: readonly F[], items: readonly I[]): Map<string | null, MixedChild<F, I>[]> {
	const known = new Set(folders.map((f) => f.id));
	const out = new Map<string | null, MixedChild<F, I>[]>();
	const add = (parent: string | null, child: MixedChild<F, I>) => {
		const list = out.get(parent);
		if (list) list.push(child);
		else out.set(parent, [child]);
	};
	for (const folder of folders) add(folder.parentId, { kind: 'folder', id: folder.id, folder });
	for (const item of items) {
		const parent = item.folderId !== null && known.has(item.folderId) ? item.folderId : null;
		add(parent, { kind: 'item', id: item.id, item });
	}
	const at = (c: MixedChild<F, I>) =>
		c.kind === 'folder' ? c.folder.position : (c.item.position ?? Number.MAX_SAFE_INTEGER);
	for (const list of out.values()) list.sort((a, b) => at(a) - at(b));
	return out;
}

const same = (a: PlaceRow | null, b: PlaceRow | null) =>
	a === b || (a !== null && b !== null && a.kind === b.kind && a.id === b.id);
const bare = ({ kind, id }: PlaceRow): PlaceRow => ({ kind, id });

/**
 * One step up (-1) or down (1) among the rows of one folder: after which row it then stands, and its
 * new index. `null`: it is the first or the last already, or not in the list.
 */
export function stepPlace(
	siblings: readonly PlaceRow[],
	row: PlaceRow,
	step: -1 | 1
): { after: PlaceRow | null; index: number } | null {
	const at = siblings.findIndex((s) => same(s, row));
	const index = at + step;
	if (at < 0 || index < 0 || index >= siblings.length) return null;
	const before = step === 1 ? siblings[index] : siblings[index - 1];
	return { after: before ? bare(before) : null, index };
}

/** A row that is on the screen, in the order of the screen. The root may be one of them. */
export type ShownRow = {
	kind: 'root' | 'folder' | 'item';
	/** Not read for the root. */
	id: string;
	/** 1 for the root, 2 for what lies in it. */
	level: number;
	/** A folder whose children are shown. */
	open?: boolean;
};

/**
 * The place between two rows that a pointer at the upper or lower edge of `rows[index]` means, and the
 * level of the line that shows it. `level` is the one the pointer is at from left to right: below the
 * last row of a folder a smaller one means after that folder. `null`: nothing would change, or a folder
 * would go into itself.
 */
export function dropPlace(
	rows: readonly ShownRow[],
	index: number,
	edge: 'above' | 'below',
	level: number,
	dragged: PlaceRow
): (TreePlace & { level: number }) | null {
	const row = rows[index];
	if (!row) return null;
	const gap = edge === 'above' ? index : index + 1;
	const above = rows[gap - 1];
	if (!above) return null;
	const inside = above.kind === 'root' || (above.kind === 'folder' && above.open);
	const highest = inside ? above.level + 1 : above.level;
	const lowest = rows[gap]?.level ?? 2;
	const at = Math.max(lowest, Math.min(highest, row.level, level));

	/** The row at this level that `rows[from]` is, or lies in. */
	const holder = (from: number, wanted: number): ShownRow | undefined => {
		let need = rows[from].level;
		for (let i = from; i >= 0 && need >= wanted; i--) {
			if (rows[i].level > need) continue;
			need = rows[i].level;
			if (need === wanted) return rows[i];
		}
		return undefined;
	};
	const after = at > above.level ? null : holder(gap - 1, at);
	if (after === undefined) return null;
	const parents: ShownRow[] = [];
	for (let l = at - 1; l > 1; l--) {
		const p = holder(gap - 1, l);
		if (!p) break;
		parents.push(p);
	}
	if (dragged.kind === 'folder' && parents.some((p) => p.id === dragged.id)) return null;
	const place: TreePlace = {
		folderId: parents[0]?.id ?? null,
		after: after && bare(after as PlaceRow)
	};
	if (same(place.after, dragged)) return null;
	// Right below the row it stands after already.
	const own = rows.findIndex((r) => r.kind === dragged.kind && r.id === dragged.id);
	if (own > 0 && rows[own].level === at) {
		let i = own - 1;
		while (rows[i].level > at) i--;
		const before = rows[i].level === at ? rows[i] : null;
		while (rows[i].level > at - 1) i--;
		const parent = rows[i];
		const parentId = parent.kind === 'root' ? null : parent.id;
		if (parentId === place.folderId && same(before as PlaceRow | null, place.after)) return null;
	}
	return { ...place, level: at };
}
