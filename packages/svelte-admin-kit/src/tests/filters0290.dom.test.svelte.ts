import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount, type Component } from 'svelte';
import DateRange from '../lib/controls/DateRange.svelte';
import { rangeState } from '../lib/controls/dateRange';
import FilterBar from '../lib/layout/FilterBar.svelte';

let mounted: Record<string, unknown>[] = [];
let narrow = false;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function show(component: Component<any, any, any>, props: Record<string, unknown>) {
	mounted.push(mount(component, { target: document.body, props }));
	flushSync();
}
const html = (text: string) => createRawSnippet(() => ({ render: () => text }));
const press = (text: string) => {
	[...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!.click();
	flushSync();
};

beforeEach(() => {
	narrow = false;
	vi.stubGlobal('matchMedia', () => ({
		get matches() {
			return narrow;
		},
		addEventListener() {},
		removeEventListener() {}
	}));
	HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
		this.open = true;
	};
	HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
		this.open = false;
	};
});
afterEach(async () => {
	await Promise.all(mounted.map((one) => unmount(one)));
	mounted = [];
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

describe('DateRange', () => {
	const base = { label: 'Created', fromLabel: 'from', toLabel: 'to', orderError: 'Wrong order' };
	const field = (at: number) => document.querySelectorAll<HTMLInputElement>('input')[at];
	const set = (at: number, value: string) => {
		field(at).value = value;
		field(at).dispatchEvent(new Event('change', { bubbles: true }));
		flushSync();
	};

	it('knows a pair, an unfinished year and a wrong order', () => {
		expect(rangeState('', '')).toBe('ok');
		expect(rangeState('2026-01-01', '')).toBe('ok');
		expect(rangeState('2026-01-01', '2026-01-01')).toBe('ok');
		expect(rangeState('2026-01-02', '2026-01-01')).toBe('order');
		expect(rangeState('0202-01-02', '')).toBe('unfinished');
	});

	it('reports what makes sense, and says why it does not report the rest', () => {
		const onchange = vi.fn();
		show(DateRange, { ...base, from: '2026-03-01', to: '2026-03-31', onchange });
		set(1, '2026-02-01');
		expect(document.querySelector('[role=alert]')?.textContent).toBe('Wrong order');
		expect(field(1).value).toBe('2026-02-01');
		set(1, '0002-04-01');
		expect(document.querySelector('[role=alert]')).toBeNull();
		expect(onchange).not.toHaveBeenCalled();
		set(1, '');
		expect(onchange.mock.calls).toEqual([['2026-03-01', '']]);
	});

	it('marks the preset that is in force', () => {
		const onchange = vi.fn();
		const presets = [
			{ label: 'March', from: '2026-03-01', to: '2026-03-31' },
			{ label: 'April', from: '2026-04-01', to: '2026-04-30' }
		];
		show(DateRange, { ...base, from: '2026-03-01', to: '2026-03-31', presets, onchange });
		press('April');
		expect(onchange).toHaveBeenCalledWith('2026-04-01', '2026-04-30');
		const pressed = [...document.querySelectorAll('[aria-pressed=true]')];
		expect(pressed.map((b) => b.textContent?.trim())).toEqual(['April']);
	});
});

describe('FilterBar', () => {
	const props = {
		search: html('<input id="q" name="q">'),
		quick: html('<input id="quick" name="quick">'),
		children: html('<input id="other" name="other">'),
		count: 2,
		chips: [{ key: 'a', label: 'A' }],
		result: '4 of 26',
		labels: {
			filters: (n: number) => `Filters: ${n}`,
			show: 'Show 4',
			reset: 'Reset',
			close: 'Close',
			remove: (label: string) => `Remove ${label}`
		}
	};
	const each = () =>
		['q', 'quick', 'other'].map((id) => document.querySelectorAll(`#${id}`).length);

	it('folds the other filters without taking them out of the page', () => {
		show(FilterBar, props);
		const more = document.querySelector('.sak-fbar-more')!;
		expect(more.classList.contains('sak-fbar-folded')).toBe(true);
		expect(each()).toEqual([1, 1, 1]);
		press('Filters: 2');
		expect(more.classList.contains('sak-fbar-folded')).toBe(false);
		expect(document.querySelector('[role=status]')?.textContent).toBe('4 of 26');
	});

	it('has all of them once in a sheet on a phone', () => {
		narrow = true;
		const onreset = vi.fn();
		show(FilterBar, { ...props, onreset });
		const dialog = document.querySelector('dialog')!;
		expect(dialog.open).toBe(false);
		expect(each()).toEqual([1, 1, 1]);
		press('Filters: 2');
		expect(dialog.open).toBe(true);
		expect(dialog.querySelector('#quick')).not.toBeNull();
		press('Reset');
		expect(onreset).toHaveBeenCalled();
		expect(dialog.open).toBe(true);
		press('Show 4');
		expect(dialog.open).toBe(false);
	});
});
