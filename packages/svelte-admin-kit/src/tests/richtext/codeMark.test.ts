import { getSchema, Mark } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { buildRichtextExtensions, RICHTEXT_MARK_TYPES } from '../../lib/richtext/extensions.js';

describe('inline code', () => {
	const own = Mark.create({ name: 'own', renderHTML: () => ['span', 0] });
	const { marks } = getSchema([...buildRichtextExtensions(), own]);

	it('refuses the other looks, and lets a mark of the app through', () => {
		for (const name of RICHTEXT_MARK_TYPES) expect(marks.code!.excludes(marks[name]!)).toBe(true);
		expect(marks.code!.excludes(marks.own!)).toBe(false);
		expect(marks.own!.create().addToSet([marks.code!.create()])).toHaveLength(2);
	});
});
