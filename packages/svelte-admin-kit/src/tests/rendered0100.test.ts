import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import TabNav, { tabIds } from '../lib/controls/TabNav.svelte';
import DataTable from '../lib/data/DataTable.svelte';
import PasswordPolicy from '../lib/feedback/PasswordPolicy.svelte';
import ButtonGroup from '../lib/controls/ButtonGroup.svelte';
import Checkbox from '../lib/controls/Checkbox.svelte';
import Button from '../lib/controls/Button.svelte';
import Stepper from '../lib/layout/Stepper.svelte';

/* Markup checks for 0.10.0, rendered with `svelte/server` (see rendered090). */
const html = (markup: string) => createRawSnippet(() => ({ render: () => markup }));
const attr = (tag: string, name: string) => tag.match(new RegExp(`${name}="([^"]*)"`))?.[1];

describe('TabNav mode="tabs"', () => {
	const tabs = [
		{ key: 'details', label: 'Details' },
		{ key: 'history', label: 'History', count: 3 },
		{ key: 'off', label: 'Off', disabled: true }
	];
	const { body } = render(TabNav, {
		props: { mode: 'tabs', tabs, value: 'history', idPrefix: 'rec', ariaLabel: 'Record' }
	});
	const buttons = [...body.matchAll(/<button[^>]*>/g)].map((m) => m[0]);

	it('is a labelled tablist of tab buttons', () => {
		expect(body).toMatch(
			/role="tablist"[^>]*aria-label="Record"|aria-label="Record"[^>]*role="tablist"/
		);
		expect(buttons).toHaveLength(3);
		for (const b of buttons) expect(b).toContain('role="tab"');
		expect(body).not.toContain('<a ');
	});

	it('marks one tab selected and puts only that one in the Tab order', () => {
		expect(buttons.map((b) => attr(b, 'aria-selected'))).toEqual(['false', 'true', 'false']);
		expect(buttons.map((b) => attr(b, 'tabindex'))).toEqual(['-1', '0', '-1']);
	});

	it('ties each tab to the panel id tabIds gives the caller', () => {
		const ids = tabIds('rec', 'history');
		const b = buttons[1];
		expect(attr(b, 'id')).toBe(ids.tab);
		expect(attr(b, 'aria-controls')).toBe(ids.panel);
	});

	it('keeps links mode as the default', () => {
		const links = render(TabNav, {
			props: { items: [{ href: '/a', label: 'A', active: true }] }
		}).body;
		expect(links).toContain('<nav');
		expect(links).toContain('aria-current="page"');
		expect(links).not.toContain('role="tab"');
	});
});

describe('DataTable sorting', () => {
	const columns = [
		{ key: 'name', label: 'Name', sortable: true },
		{ key: 'stage', label: 'Stage', sortable: true },
		{ key: 'note', label: 'Note' },
		{
			key: 'all',
			label: 'Select all',
			header: html('<input type="checkbox" aria-label="Select all">')
		}
	];
	const row = html('<tr><td>x</td></tr>');

	it('makes sortable headers buttons and sets aria-sort on the sorted one only', () => {
		const { body } = render(DataTable, {
			props: { columns, rows: [], row, sort: { key: 'stage', dir: 'desc' }, onsort: () => {} }
		});
		const ths = [...body.matchAll(/<th[^>]*>[\s\S]*?<\/th>/g)].map((m) => m[0]);
		expect(ths).toHaveLength(4);
		expect(ths[0]).toContain('class="sak-th-sort');
		expect(ths[0]).not.toContain('aria-sort');
		expect(ths[1]).toContain('aria-sort="descending"');
		expect(ths[1]).toContain('sak-th-sort-desc');
		expect(ths[2]).not.toContain('<button');
		expect(ths[3]).toContain('aria-label="Select all"');
		expect(ths[3]).not.toContain('<button');
	});

	it('draws plain headers without onsort', () => {
		const { body } = render(DataTable, { props: { columns, rows: [], row } });
		expect(body).not.toContain('sak-th-sort');
	});
});

describe('PasswordPolicy progress and chips', () => {
	const { body } = render(PasswordPolicy, {
		props: {
			rules: [
				{ label: 'At least 12 characters', ok: false, progress: { current: 5, total: 12 } },
				{ label: '3 of 4 classes', ok: true, progress: { current: 3, total: 4 } }
			],
			chips: [
				{ label: 'a-z', met: true, srLabel: 'Lowercase' },
				{ label: '!@#', met: false, srLabel: 'Special' }
			],
			chipsLabel: 'Character classes',
			stateLabel: (ok: boolean) => (ok ? 'met' : 'not met'),
			variant: 'auth'
		}
	});

	it('shows each rule’s progress', () => {
		expect(body).toContain('5/12');
		expect(body).toContain('3/4');
	});

	it('names the chips list and speaks each chip’s class and state', () => {
		expect(body).toMatch(/<ul[^>]*aria-label="Character classes"/);
		expect(body).toContain('Lowercase, met');
		expect(body).toContain('Special, not met');
		expect(body).toMatch(/data-met="true"/);
	});
});

describe('small 0.10.0 additions', () => {
	it('ButtonGroup: an icon-only option keeps its label as the name', () => {
		const { body } = render(ButtonGroup, {
			props: {
				value: 'list',
				onselect: () => {},
				options: [
					{ value: 'list', label: 'List', icon: html('<svg></svg>'), iconOnly: true },
					{ value: 'board', label: 'Board', icon: html('<svg></svg>') }
				]
			}
		});
		expect(body).toMatch(/<button[^>]*aria-label="List"/);
		expect(body).toContain('Board');
	});

	it('Checkbox: children become the label', () => {
		const { body } = render(Checkbox, { props: { children: html('<b>Rich</b> label') } });
		const label = body.match(/<label[^>]*>([\s\S]*?)<\/label>/)?.[1] ?? '';
		expect(label).toContain('<b>Rich</b> label');
	});

	it('Button: the toggle appearance reports its state', () => {
		const { body } = render(Button, {
			props: { appearance: 'toggle', ariaPressed: true, children: html('Only mine') }
		});
		expect(body).toContain('sak-btn-fill-toggle');
		expect(body).toContain('aria-pressed="true"');
	});

	it('Stepper: orientation is rendered', () => {
		const { body } = render(Stepper, {
			props: { steps: [{ label: 'One' }, { label: 'Two' }], orientation: 'vertical' }
		});
		expect(body).toContain('data-orientation="vertical"');
	});
});
