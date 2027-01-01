import { describe, expect, it } from 'vitest';
import {
	buildFolderTree,
	byIdMap,
	checkPlacement,
	cleanFolderName,
	descendantIds,
	folderPath,
	foldersOnPathTo,
	MAX_FOLDER_DEPTH,
	resolveFolderPath,
	subtreeHeight
} from '../lib/folders/folderTree';

const f = (id: string, parentId: string | null, name = id, position = 0) => ({
	id,
	name,
	parentId,
	position
});

/** A chain a → b → … of `n` folders. */
function chain(n: number) {
	return Array.from({ length: n }, (_, i) => f(`c${i + 1}`, i === 0 ? null : `c${i}`));
}

describe('cleanFolderName', () => {
	it('folds spaces and refuses an empty name, a slash and a long name', () => {
		expect(cleanFolderName('  Logs   2025 ')).toEqual({ ok: true, name: 'Logs 2025' });
		expect(cleanFolderName('   ')).toEqual({ ok: false, key: 'folderNameRequired' });
		expect(cleanFolderName(5)).toEqual({ ok: false, key: 'folderNameRequired' });
		expect(cleanFolderName('a/b')).toEqual({ ok: false, key: 'folderNameSlash' });
		expect(cleanFolderName('x'.repeat(81))).toEqual({ ok: false, key: 'folderNameTooLong' });
	});
});

describe('checkPlacement', () => {
	it('allows eight levels and refuses a ninth', () => {
		const eight = chain(MAX_FOLDER_DEPTH);
		expect(checkPlacement(chain(7), null, 'c7')).toBe('ok');
		expect(checkPlacement(eight, null, 'c8')).toBe('tooDeep');
		expect(checkPlacement(eight, null, 'c8', 9)).toBe('ok');
	});

	it('refuses moving a folder into itself or a descendant', () => {
		const fs = chain(3);
		expect(checkPlacement(fs, 'c1', 'c1')).toBe('cycle');
		expect(checkPlacement(fs, 'c1', 'c3')).toBe('cycle');
		expect(checkPlacement(fs, 'c3', null)).toBe('ok');
	});

	it('counts the height of what is moved', () => {
		// x has 3 levels; under a 6-deep chain it would reach 9.
		const fs = [...chain(6), f('x', null), f('y', 'x'), f('z', 'y')];
		expect(subtreeHeight('x', fs)).toBe(3);
		expect(checkPlacement(fs, 'x', 'c5')).toBe('ok');
		expect(checkPlacement(fs, 'x', 'c6')).toBe('tooDeep');
	});

	it('reports an unknown parent', () => {
		expect(checkPlacement(chain(1), null, 'nope')).toBe('parentNotFound');
	});
});

describe('paths', () => {
	const fs = [f('s', null, 'samples'), f('l', 's', 'Logs'), f('o', null, 'Other')];
	it('builds and resolves a path', () => {
		expect(folderPath('l', byIdMap(fs))).toBe('/samples/Logs');
		expect(folderPath(null, byIdMap(fs))).toBe('/');
		expect(resolveFolderPath('/samples/LOGS/', fs)).toBe('l');
		expect(resolveFolderPath('/', fs)).toBeNull();
		expect(resolveFolderPath('/samples/none', fs)).toBeUndefined();
	});
	it('lists descendants', () => {
		expect([...descendantIds('s', fs)]).toEqual(['l']);
	});
});

describe('buildFolderTree', () => {
	it('orders folders by position then name, puts items in their folder and counts them', () => {
		const fs = [
			f('b', null, 'B', 1),
			f('a', null, 'A', 1),
			f('first', null, 'Z', 0),
			f('a1', 'a', 'A1')
		];
		const items = [
			{ id: 't1', name: 'beta', folderId: 'a1' },
			{ id: 't2', name: 'alpha', folderId: 'a1' },
			{ id: 't3', name: 'root', folderId: null },
			{ id: 't4', name: 'lost', folderId: 'deleted-folder' }
		];
		const tree = buildFolderTree(fs, items, (i) => i.name);
		expect(tree.roots.map((n) => n.folder.id)).toEqual(['first', 'a', 'b']);
		const a = tree.roots[1];
		expect(a.itemCount).toBe(2);
		expect(a.children[0].items.map((i) => i.id)).toEqual(['t2', 't1']);
		expect(a.children[0].depth).toBe(2);
		expect(tree.items.map((i) => i.id)).toEqual(['t4', 't3']);
	});
});

describe('foldersOnPathTo', () => {
	// root ─ a ─ a1 ─ a11
	//      │    └ a2
	//      └ b
	const tree = [f('a', null), f('a1', 'a'), f('a11', 'a1'), f('a2', 'a'), f('b', null)];

	it('keeps the named folders and their ancestors, and nothing else', () => {
		expect(foldersOnPathTo(tree, ['a11']).map((x) => x.id)).toEqual(['a', 'a1', 'a11']);
		expect(foldersOnPathTo(tree, ['a2', 'b']).map((x) => x.id)).toEqual(['a', 'a2', 'b']);
	});

	it('skips the root, unknown ids and repeats', () => {
		expect(foldersOnPathTo(tree, [null, 'zz', 'a1', 'a1']).map((x) => x.id)).toEqual(['a', 'a1']);
		expect(foldersOnPathTo(tree, [])).toEqual([]);
	});
});
