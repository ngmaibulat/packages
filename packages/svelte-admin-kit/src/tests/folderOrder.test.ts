import { describe, expect, it } from 'vitest';
import {
	dropPlace,
	mixedChildren,
	stepPlace,
	type PlaceRow,
	type ShownRow
} from '../lib/folders/order';

const f = (id: string): PlaceRow => ({ kind: 'folder', id });
const i = (id: string): PlaceRow => ({ kind: 'item', id });

describe('mixedChildren', () => {
	it('is one list by position, with a folder first at the same one', () => {
		const folders = [
			{ id: 'a', name: 'A', parentId: null, position: 1 },
			{ id: 'b', name: 'B', parentId: 'a', position: 0 }
		];
		const items = [
			{ id: 'z', folderId: null, position: 1 },
			{ id: 'x', folderId: null, position: 0 },
			{ id: 'last', folderId: null },
			{ id: 'lost', folderId: 'gone', position: 2 }
		];
		const got = mixedChildren(folders, items);
		expect(got.get(null)!.map((c) => c.id)).toEqual(['x', 'a', 'z', 'lost', 'last']);
		expect(got.get('a')!.map((c) => c.id)).toEqual(['b']);
	});
});

describe('stepPlace', () => {
	const rows = [i('1'), f('2'), i('3')];
	it('says after which row it then stands', () => {
		expect(stepPlace(rows, i('3'), -1)).toEqual({ after: i('1'), index: 1 });
		expect(stepPlace(rows, f('2'), -1)).toEqual({ after: null, index: 0 });
		expect(stepPlace(rows, i('1'), 1)).toEqual({ after: f('2'), index: 1 });
	});
	it('stops at the ends, and knows a folder from an item', () => {
		expect(stepPlace(rows, i('1'), -1)).toBeNull();
		expect(stepPlace(rows, i('3'), 1)).toBeNull();
		expect(stepPlace(rows, i('2'), 1)).toBeNull();
	});
});

describe('dropPlace', () => {
	// root / a (open: a1, b (open: b1)) / c (closed) / x
	const rows: ShownRow[] = [
		{ kind: 'root', id: '', level: 1 },
		{ kind: 'folder', id: 'a', level: 2, open: true },
		{ kind: 'item', id: 'a1', level: 3 },
		{ kind: 'folder', id: 'b', level: 3, open: true },
		{ kind: 'item', id: 'b1', level: 4 },
		{ kind: 'folder', id: 'c', level: 2 },
		{ kind: 'item', id: 'x', level: 2 }
	];
	const at = (id: string, edge: 'above' | 'below', level: number, dragged: PlaceRow) =>
		dropPlace(
			rows,
			rows.findIndex((r) => r.id === id),
			edge,
			level,
			dragged
		);

	it('the upper edge is before the row, whatever lies above it', () => {
		expect(at('c', 'above', 9, i('x'))).toEqual({ folderId: null, after: f('a'), level: 2 });
		expect(at('a', 'above', 9, i('x'))).toEqual({ folderId: null, after: null, level: 2 });
	});
	it('the lower edge is after it, and below an open folder the first place inside', () => {
		expect(at('a1', 'below', 9, i('x'))).toEqual({ folderId: 'a', after: i('a1'), level: 3 });
		expect(at('a', 'below', 2, i('x'))).toEqual({ folderId: 'a', after: null, level: 3 });
		expect(at('', 'below', 1, i('x'))).toEqual({ folderId: null, after: null, level: 2 });
	});
	it('below the last child the pointer chooses the level', () => {
		expect(at('b1', 'below', 9, i('x'))).toEqual({ folderId: 'b', after: i('b1'), level: 4 });
		expect(at('b1', 'below', 3, i('x'))).toEqual({ folderId: 'a', after: f('b'), level: 3 });
		expect(at('b1', 'below', 0, i('x'))).toEqual({ folderId: null, after: f('a'), level: 2 });
	});
	it('never a folder into itself', () => {
		expect(at('a1', 'below', 3, f('a'))).toBeNull();
		expect(at('b1', 'below', 4, f('a'))).toBeNull();
		expect(at('b1', 'below', 4, f('b'))).toBeNull();
	});
	it('not where it stands already', () => {
		expect(at('x', 'above', 2, i('x'))).toBeNull();
		expect(at('c', 'below', 2, i('x'))).toBeNull();
		expect(at('x', 'below', 2, i('x'))).toBeNull();
		expect(at('a', 'below', 3, i('a1'))).toBeNull();
		expect(at('a1', 'below', 3, f('b'))).toBeNull();
		// The same row one level up is another place.
		expect(at('b1', 'below', 3, i('b1'))).toEqual({ folderId: 'a', after: f('b'), level: 3 });
	});
});
