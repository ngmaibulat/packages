import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import {
	buildRichtextExtensions,
	ENTITY_LINK_CLASS,
	MENTION_PILL_CLASS
} from '../../lib/richtext/extensions.js';

// The mention node's own toDOM spec — what generateHTML serializes on a
// consumer's server — read as [tag, attrs, text] without needing a DOM.
function render(
	attrs: Record<string, unknown>,
	options?: Parameters<typeof buildRichtextExtensions>[0]
) {
	const schema = getSchema(buildRichtextExtensions(options));
	const node = schema.nodes.mention.create(attrs);
	const spec = schema.nodes.mention.spec.toDOM!(node) as [string, Record<string, string>, string];
	const [, a, text] = spec;
	return { getAttribute: (k: string) => a[k] ?? null, textContent: text };
}

describe('mention kinds', () => {
	it('keeps the person pill by default, unknown kinds falling back to engineer', () => {
		const a = render({ id: 'u1', label: 'Ann', kind: 'user' });
		expect(a.getAttribute('href')).toBe('/users/u1');
		expect(a.textContent).toBe('@Ann');
		expect(a.getAttribute('class')).toBe(MENTION_PILL_CLASS);
		expect(render({ id: 'e1', label: 'Bob', kind: 'nope' }).getAttribute('href')).toBe(
			'/engineers/e1'
		);
	});

	it('renders a consumer-defined kind with its own route, prefix and class', () => {
		const a = render(
			{ id: 's1', label: 'Proxy', kind: 'source' },
			{
				mentionKinds: {
					source: { routeBase: '/sources', prefix: 'SRC:', className: ENTITY_LINK_CLASS }
				}
			}
		);
		expect(a.getAttribute('href')).toBe('/sources/s1');
		expect(a.textContent).toBe('SRC:Proxy');
		expect(a.getAttribute('class')).toBe(ENTITY_LINK_CLASS);
		expect(a.getAttribute('data-kind')).toBe('source');
	});
});
