import { describe, expect, it } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import DescriptionList from '../lib/data/DescriptionList.svelte';
import Pagination from '../lib/data/Pagination.svelte';
import { pageRange } from '../lib/data/pagination';
import { barPercent } from '../lib/feedback/bar';
import Meter from '../lib/feedback/Meter.svelte';
import ProgressBar from '../lib/feedback/ProgressBar.svelte';
import Disclosure from '../lib/layout/Disclosure.svelte';

describe('pageRange', () => {
	it.each([
		[1, 50, 312, { from: 1, to: 50, last: 7, previous: null, next: 2 }],
		[7, 50, 312, { from: 301, to: 312, last: 7, previous: 6, next: null }],
		[2, 50, 100, { from: 51, to: 100, last: 2, previous: 1, next: null }],
		[1, 50, 0, { from: 0, to: 0, last: 1, previous: null, next: null }],
		// Past the end: nothing is shown, and "previous" leads to rows again.
		[9, 50, 120, { from: 0, to: 0, last: 3, previous: 3, next: null }],
		[3, 50, 0, { from: 0, to: 0, last: 1, previous: 1, next: null }],
		[NaN, 0, 3, { from: 1, to: 1, last: 3, previous: null, next: 2 }]
	])('page %s of %s rows each, %s rows', (page, size, total, expected) => {
		expect(pageRange(page, size, total)).toEqual(expected);
	});
});

describe('barPercent', () => {
	it.each([
		[30, 0, 60, 50],
		[-5, 0, 60, 0],
		[90, 0, 60, 100],
		[15, 10, 20, 50],
		[1, 0, 0, 0],
		[NaN, 0, 10, 0]
	])('%s between %s and %s', (value, min, max, expected) => {
		expect(barPercent(value, min, max)).toBe(expected);
	});
});

const text = (html: string) => createRawSnippet(() => ({ render: () => html }));

describe('server markup', () => {
	it('DescriptionList is a <dl> and adds no dash of its own', () => {
		const { body } = render(DescriptionList, {
			props: {
				items: [
					{ key: 'a', term: 'Host', value: 'db1' },
					{ key: 'b', term: 'Port', value: 0 },
					{ key: 'c', term: 'Note', value: '' }
				]
			}
		});
		const plain = body.replace(/<!--.*?-->/g, '').replace(/ class="[^"]*"/g, '');
		expect(plain).toMatch(/<dl>.*<dt>Host<\/dt>\s*<dd>\s*db1\s*<\/dd>/s);
		expect(plain).toMatch(/<dt>Port<\/dt>\s*<dd>\s*0\s*<\/dd>/);
		expect(plain).toMatch(/<dt>Note<\/dt>\s*<dd>\s*<\/dd>/);
	});

	it('Pagination draws links, and a disabled one at the end leads nowhere', () => {
		const { body } = render(Pagination, {
			props: {
				page: 1,
				pageSize: 10,
				total: 25,
				href: (n: number) => `/log?page=${n}`,
				label: 'Log pages',
				rangeLabel: (from: number, to: number, total: number) => `${from}–${to} of ${total}`,
				previousLabel: 'Back',
				nextLabel: 'Next'
			}
		});
		expect(body).toMatch(/<nav[^>]*aria-label="Log pages"/);
		expect(body).toContain('1–10 of 25');
		expect(body.match(/href="[^"]*"/g)).toEqual(['href="/log?page=2"']);
		expect(body).toMatch(/<a[^>]*aria-disabled="true"[^>]*>(<!--.*?-->)*Back/);
	});

	it('a bar without a value has no aria-valuenow; a Meter reports its own scale', () => {
		const waiting = render(ProgressBar, { props: { label: 'Import' } }).body;
		expect(waiting).toContain('role="progressbar"');
		expect(waiting).not.toContain('aria-valuenow');
		expect(render(ProgressBar, { props: { label: 'x', value: 3, max: 8 } }).body).toContain(
			'aria-valuenow="38"'
		);
		const meter = render(Meter, {
			props: { label: 'Disk', value: 120, max: 500, valueText: '120 GB' }
		}).body;
		expect(meter).toMatch(/role="meter".*aria-valuemax="500".*aria-valuenow="120"/s);
		expect(meter).toContain('width: 24%');
	});

	it('Disclosure puts its content in the page while folded', () => {
		const { body } = render(Disclosure, {
			props: { title: 'History', hint: '3', children: text('<p>old</p>') }
		});
		expect(body).toMatch(/<details(?![^>]*\bopen\b)/);
		expect(body).toContain('<p>old</p>');
	});
});
