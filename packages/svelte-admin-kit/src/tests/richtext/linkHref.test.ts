import { describe, expect, it } from 'vitest';
import { normalizeLinkHref } from '../../lib/richtext/linkHref.js';

describe('normalizeLinkHref', () => {
	it.each([
		['https://x.y/a?b#c', 'https://x.y/a?b#c'],
		['HTTPS://X.y', 'HTTPS://X.y'],
		['http://intranet', 'http://intranet'],
		['mailto:a@b.c', 'mailto:a@b.c'],
		['tel:12345', 'tel:12345'],
		['/docs/5', '/docs/5'],
		['/', '/'],
		['#part', '#part'],
		['  example.com ', 'https://example.com'],
		['example.com/a?b=1#c', 'https://example.com/a?b=1#c'],
		['пример.рф/путь', 'https://пример.рф/путь'],
		['10.0.0.1:8443', 'https://10.0.0.1:8443'],
		['localhost:3000', 'https://localhost:3000'],
		['server:8443/x', 'https://server:8443/x'],
		['[::1]:80/x', 'https://[::1]:80/x'],
		['//x.y/z', 'https://x.y/z'],
		['user@x.y', 'mailto:user@x.y'],
		['https://x.y/a b', 'https://x.y/a%20b']
	])('%s → %s', (input, expected) => {
		expect(normalizeLinkHref(input)).toBe(expected);
	});

	it.each([
		'',
		'   ',
		'intranet',
		'server name',
		'example.com/a b',
		'https:',
		'javascript:alert(1)',
		'JavaScript:alert(1)',
		'java\nscript:alert(1)',
		'java\tscript:alert(1)',
		'data:text/html,x',
		'vbscript:x',
		'file:///etc/passwd',
		'/\\evil.example',
		'\\\\server\\share'
	])('refuses %j', (input) => {
		expect(normalizeLinkHref(input)).toBeNull();
	});
});
