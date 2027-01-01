// The rules of a tree of folders: the name, the depth, no folder inside itself, paths, and the
// tree that is drawn. It knows nothing of what lies in the folders. No Svelte and no browser, so a
// server can use the same rules. A folder is for order only: nothing here says who may see what.

/** The limits without one of your own. */
export const MAX_FOLDER_DEPTH = 8;
export const FOLDER_NAME_MAX = 80;

export type FolderLike = {
	id: string;
	name: string;
	parentId: string | null;
	position: number;
};

export type FolderNameError = 'folderNameRequired' | 'folderNameSlash' | 'folderNameTooLong';

/** A folder name: spaces folded, not empty, not too long, no '/' (a path must read one way). */
export function cleanFolderName(
	raw: unknown,
	max = FOLDER_NAME_MAX
): { ok: true; name: string } | { ok: false; key: FolderNameError } {
	if (typeof raw !== 'string') return { ok: false, key: 'folderNameRequired' };
	const name = raw.replace(/\s+/g, ' ').trim();
	if (!name) return { ok: false, key: 'folderNameRequired' };
	if (name.includes('/')) return { ok: false, key: 'folderNameSlash' };
	if (name.length > max) return { ok: false, key: 'folderNameTooLong' };
	return { ok: true, name };
}

export function byIdMap<F extends FolderLike>(folders: readonly F[]): Map<string, F> {
	return new Map(folders.map((f) => [f.id, f]));
}

/** The folder's ancestors, nearest first. Stops on a loop (cannot happen, but never hangs). */
export function ancestors<F extends FolderLike>(id: string, byId: Map<string, F>): F[] {
	const out: F[] = [];
	const seen = new Set<string>([id]);
	let cur = byId.get(id)?.parentId ?? null;
	while (cur && !seen.has(cur)) {
		seen.add(cur);
		const f = byId.get(cur);
		if (!f) break;
		out.push(f);
		cur = f.parentId;
	}
	return out;
}

/** Depth of a folder: 1 for a folder in the root. */
export function depthOf<F extends FolderLike>(id: string, byId: Map<string, F>): number {
	return byId.has(id) ? ancestors(id, byId).length + 1 : 0;
}

/** Every folder below `id` (not `id` itself). */
export function descendantIds<F extends FolderLike>(
	id: string,
	folders: readonly F[]
): Set<string> {
	const kids = childrenMap(folders);
	const out = new Set<string>();
	const stack = [id];
	while (stack.length) {
		for (const c of kids.get(stack.pop()!) ?? []) {
			if (out.has(c.id) || c.id === id) continue;
			out.add(c.id);
			stack.push(c.id);
		}
	}
	return out;
}

/** Levels of the subtree rooted at `id`: 1 for a folder with no sub-folders. */
export function subtreeHeight<F extends FolderLike>(id: string, folders: readonly F[]): number {
	const kids = childrenMap(folders);
	const walk = (fid: string, seen: Set<string>): number => {
		let h = 0;
		for (const c of kids.get(fid) ?? []) {
			if (seen.has(c.id)) continue;
			seen.add(c.id);
			h = Math.max(h, walk(c.id, seen));
		}
		return h + 1;
	};
	return walk(id, new Set([id]));
}

export type PlaceCheck = 'ok' | 'cycle' | 'tooDeep' | 'parentNotFound';

/**
 * Whether a folder may go under `parentId` (null = the root). `folderId` null
 * means a NEW folder (height 1). Moving into itself or a descendant is a
 * cycle; the deepest folder of the moved subtree must stay within `maxDepth` levels.
 */
export function checkPlacement<F extends FolderLike>(
	folders: readonly F[],
	folderId: string | null,
	parentId: string | null,
	maxDepth = MAX_FOLDER_DEPTH
): PlaceCheck {
	const byId = byIdMap(folders);
	if (parentId !== null && !byId.has(parentId)) return 'parentNotFound';
	if (folderId !== null && parentId !== null) {
		if (parentId === folderId || descendantIds(folderId, folders).has(parentId)) return 'cycle';
	}
	const parentDepth = parentId === null ? 0 : depthOf(parentId, byId);
	const height = folderId === null ? 1 : subtreeHeight(folderId, folders);
	return parentDepth + height > maxDepth ? 'tooDeep' : 'ok';
}

/** '/a/b' for a folder, '/' for the root (null). Unknown id → null. */
export function folderPath<F extends FolderLike>(
	id: string | null,
	byId: Map<string, F>
): string | null {
	if (id === null) return '/';
	const f = byId.get(id);
	if (!f) return null;
	return '/' + [...ancestors(id, byId).reverse(), f].map((x) => x.name).join('/');
}

/** The parts of a path: '/a//b/' → ['a', 'b']. */
export function splitFolderPath(path: string): string[] {
	return path
		.split('/')
		.map((p) => p.replace(/\s+/g, ' ').trim())
		.filter(Boolean);
}

/**
 * The folder a path names: null for the root ('/' or ''), undefined when some
 * part does not exist. Upper and lower case are the same.
 */
export function resolveFolderPath<F extends FolderLike>(
	path: string,
	folders: readonly F[]
): string | null | undefined {
	let cur: string | null = null;
	for (const part of splitFolderPath(path)) {
		const lower = part.toLocaleLowerCase();
		const next: F | undefined = folders.find(
			(f) => f.parentId === cur && f.name.toLocaleLowerCase() === lower
		);
		if (!next) return undefined;
		cur = next.id;
	}
	return cur;
}

function compareFolders(a: FolderLike, b: FolderLike): number {
	return a.position - b.position || a.name.localeCompare(b.name);
}

export function childrenMap<F extends FolderLike>(folders: readonly F[]): Map<string | null, F[]> {
	const m = new Map<string | null, F[]>();
	for (const f of folders) {
		const k = f.parentId;
		if (!m.has(k)) m.set(k, []);
		m.get(k)!.push(f);
	}
	for (const list of m.values()) list.sort(compareFolders);
	return m;
}

export type TreeNode<F extends FolderLike, I> = {
	folder: F;
	depth: number;
	children: TreeNode<F, I>[];
	items: I[];
	/** Items in this folder and every folder below it. */
	itemCount: number;
};

export type FolderTree<F extends FolderLike, I> = { roots: TreeNode<F, I>[]; items: I[] };

/**
 * The tree: folders by position then name, items in their folder (sorted by
 * `itemName`). An item whose folder is unknown lies in the root.
 */
export function buildFolderTree<F extends FolderLike, I extends { folderId: string | null }>(
	folders: readonly F[],
	items: readonly I[],
	itemName: (item: I) => string
): FolderTree<F, I> {
	const kids = childrenMap(folders);
	const known = new Set(folders.map((f) => f.id));
	const byFolder = new Map<string | null, I[]>();
	for (const it of items) {
		const k = it.folderId !== null && known.has(it.folderId) ? it.folderId : null;
		if (!byFolder.has(k)) byFolder.set(k, []);
		byFolder.get(k)!.push(it);
	}
	for (const list of byFolder.values()) list.sort((a, b) => itemName(a).localeCompare(itemName(b)));
	const seen = new Set<string>();
	const build = (f: F, depth: number): TreeNode<F, I> => {
		seen.add(f.id);
		const children = (kids.get(f.id) ?? [])
			.filter((c) => !seen.has(c.id))
			.map((c) => build(c, depth + 1));
		const own = byFolder.get(f.id) ?? [];
		return {
			folder: f,
			depth,
			children,
			items: own,
			itemCount: own.length + children.reduce((n, c) => n + c.itemCount, 0)
		};
	};
	return { roots: (kids.get(null) ?? []).map((f) => build(f, 1)), items: byFolder.get(null) ?? [] };
}

/**
 * The folders `ids` name and every folder above them, nothing else: for a reader who may see only
 * the way to what they can open. Other folders are left out with their names. Unknown ids are
 * skipped; the order is that of `folders`.
 */
export function foldersOnPathTo<F extends FolderLike>(
	folders: readonly F[],
	ids: Iterable<string | null>
): F[] {
	const byId = byIdMap(folders);
	const keep = new Set<string>();
	for (const id of ids) {
		if (id === null || !byId.has(id) || keep.has(id)) continue;
		keep.add(id);
		for (const a of ancestors(id, byId)) keep.add(a.id);
	}
	return folders.filter((f) => keep.has(f.id));
}
