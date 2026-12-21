import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import { buildRichtextExtensions } from '../lib/richtext/extensions.js';

// 0.12.0: a collaborative editor leaves StarterKit's undo out (the Collaboration
// extension brings its own); every other editor keeps it.
function starterKit(options?: Parameters<typeof buildRichtextExtensions>[0]) {
	const kit = buildRichtextExtensions(options).find((e) => e.name === 'starterKit');
	if (!kit) throw new Error('no StarterKit');
	return kit.options as Record<string, unknown>;
}

describe('buildRichtextExtensions undoRedo', () => {
	it('keeps the undo history by default', () => {
		expect(starterKit().undoRedo).not.toBe(false);
		expect(starterKit({ undoRedo: true }).undoRedo).not.toBe(false);
	});

	it('leaves it out when asked', () => {
		expect(starterKit({ undoRedo: false }).undoRedo).toBe(false);
	});

	it('does not change the schema, so stored documents read the same', () => {
		const a = getSchema(buildRichtextExtensions());
		const b = getSchema(buildRichtextExtensions({ undoRedo: false }));
		expect(Object.keys(b.nodes)).toEqual(Object.keys(a.nodes));
		expect(Object.keys(b.marks)).toEqual(Object.keys(a.marks));
	});
});
