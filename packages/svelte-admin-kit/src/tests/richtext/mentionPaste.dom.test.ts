import { generateHTML, generateJSON } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { buildRichtextExtensions } from '../../lib/richtext/extensions.js';

describe('a mention that is copied', () => {
	const extensions = buildRichtextExtensions({
		mentionKinds: {
			engineer: { routeBase: '/users', prefix: '@' },
			macro: { routeBase: '#macro', prefix: '' }
		}
	});
	it.each([
		['engineer', 'u1', 'Ann'],
		['macro', 'status:green', 'Ready']
	])('%s stays a mention, and a link beside it a link', (kind, id, label) => {
		const doc = {
			type: 'doc',
			content: [
				{
					type: 'paragraph',
					content: [
						{ type: 'mention', attrs: { id, label, kind } },
						{
							type: 'text',
							text: 'site',
							marks: [{ type: 'link', attrs: { href: 'https://example.org' } }]
						}
					]
				}
			]
		};
		const [mention, link] = generateJSON(generateHTML(doc, extensions), extensions).content[0]
			.content;
		expect(mention).toMatchObject({ type: 'mention', attrs: { id, label, kind } });
		expect(mention.marks).toBeUndefined();
		expect(link.marks[0]).toMatchObject({ type: 'link', attrs: { href: 'https://example.org' } });
	});
});
