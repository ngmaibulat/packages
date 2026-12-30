import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount, type Component } from 'svelte';
import Combobox from '../lib/controls/Combobox.svelte';
import MultiSelectDialog from '../lib/overlay/MultiSelectDialog.svelte';

let mounted: Record<string, unknown>[] = [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function show(component: Component<any, any, any>, props: Record<string, unknown>) {
	mounted.push(mount(component, { target: document.body, props }));
	flushSync();
}
const input = () => document.querySelector<HTMLInputElement>('.sak-multi-input')!;
const rows = () => [...document.querySelectorAll<HTMLElement>('[role=option]')];
const chips = () =>
	[...document.querySelectorAll('.sak-multi-chip')].map((c) => c.textContent?.trim());
const status = () => document.querySelector('[role=status]')?.textContent?.trim();
function key(name: string) {
	const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
	document.activeElement!.dispatchEvent(event);
	flushSync();
	return event;
}
function type(text: string, at = input()) {
	at.value = text;
	at.dispatchEvent(new Event('input', { bubbles: true }));
	flushSync();
}
async function settle(ms = 0) {
	await vi.advanceTimersByTimeAsync(ms);
	await tick();
	flushSync();
}

beforeEach(() => {
	vi.useFakeTimers();
	HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
		this.open = true;
	};
	HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
		this.open = false;
	};
});
afterEach(async () => {
	vi.useRealTimers();
	await Promise.all(mounted.map((one) => unmount(one)));
	mounted = [];
	document.body.replaceChildren();
});

const items = ['Ann', 'Bob', 'Cid'].map((label) => ({ id: label.toLowerCase(), label }));
const base = {
	multiple: true,
	label: 'People',
	searchLabel: 'Search',
	emptyLabel: 'None',
	removeLabel: (name: string) => `Remove ${name}`
};

describe('Combobox with several values', () => {
	it('stays open, keeps the row in its place, and removes on a second choice', () => {
		const onchange = vi.fn();
		show(Combobox, { ...base, items, onchange });
		input().focus();
		key('ArrowDown');
		expect(rows()).toHaveLength(3);
		key('ArrowDown');
		expect(key('Enter').defaultPrevented).toBe(true);
		expect(onchange).toHaveBeenLastCalledWith(['bob'], [items[1]]);
		expect(chips()).toEqual(['Bob']);
		expect(rows().map((r) => r.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
		key('Enter');
		expect(chips()).toEqual([]);
	});

	it('goes to the chips with Backspace, and the next one removes', async () => {
		show(Combobox, { ...base, items, value: ['ann', 'bob', 'cid'] });
		input().focus();
		key('Backspace');
		expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove Cid');
		expect(chips()).toHaveLength(3);
		key('ArrowLeft');
		key('Backspace');
		await settle();
		expect(chips()).toEqual(['Ann', 'Cid']);
		expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove Cid');
		key('ArrowRight');
		expect(document.activeElement).toBe(input());
	});

	it('keeps a locked chip, and names an id that no result has', () => {
		const selectedItems = [{ id: 'zed', label: 'Zed', locked: true }];
		show(Combobox, { ...base, items, value: ['zed', 'ann'], selectedItems });
		expect(chips()).toEqual(['Zed', 'Ann']);
		expect(document.querySelectorAll('.sak-multi-chip button')).toHaveLength(1);
	});

	it('stops at max and says why', () => {
		show(Combobox, { ...base, items, value: ['ann'], max: 2, maxNote: 'At most two' });
		input().focus();
		key('ArrowDown');
		rows()[1].click();
		flushSync();
		expect(chips()).toEqual(['Ann', 'Bob']);
		expect(rows()).toHaveLength(0);
		expect(document.body.textContent).toContain('At most two');
		key('ArrowDown');
		expect(rows()).toHaveLength(0);
	});

	it('gives the form one field for each value', () => {
		const form = document.body.appendChild(document.createElement('form'));
		mounted.push(
			mount(Combobox, {
				target: form,
				props: { ...base, multiple: true, items, value: ['ann', 'cid'], name: 'who' }
			})
		);
		flushSync();
		expect(new FormData(form).getAll('who')).toEqual(['ann', 'cid']);
	});

	it('a failed search says so, keeps the choice, and can be repeated', async () => {
		let fail = false;
		const search = vi.fn(async () => {
			if (fail) throw new Error('down');
			return items;
		});
		const words = { loadingLabel: 'Wait', errorLabel: 'Failed', retryLabel: 'Repeat' };
		show(Combobox, { ...base, search, ...words });
		input().focus();
		key('ArrowDown');
		expect(status()).toBe('Wait');
		await settle();
		key('Enter');
		expect(chips()).toEqual(['Ann']);
		fail = true;
		type('x');
		await settle(249);
		expect(search).toHaveBeenCalledTimes(1);
		await settle(1);
		expect(search).toHaveBeenCalledTimes(2);
		expect(status()).toBe('Failed');
		expect(chips()).toEqual(['Ann']);
		fail = false;
		[...document.querySelectorAll('button')]
			.find((b) => b.textContent?.trim() === 'Repeat')!
			.click();
		await settle();
		expect(rows()).toHaveLength(3);
		expect(chips()).toEqual(['Ann']);
	});
});

describe('MultiSelectDialog with a server search', () => {
	it('keeps the chosen with their names, whatever the search says', async () => {
		const onapply = vi.fn();
		const search = vi.fn(async (query: string) =>
			items.filter((item) => item.label.includes(query))
		);
		show(MultiSelectDialog, {
			open: true,
			search,
			selected: ['zed'],
			selectedItems: [{ id: 'zed', label: 'Zed' }],
			title: 'People',
			searchLabel: 'Search',
			resultsHeading: 'Results',
			selectedHeading: (n: number) => `Chosen (${n})`,
			emptyResults: 'None',
			emptySelected: 'Nobody',
			moreResults: () => '',
			selectAllLabel: 'All',
			removeLabel: (name: string) => `Remove ${name}`,
			applyLabel: 'Apply',
			cancelLabel: 'Cancel',
			closeLabel: 'Close',
			loadingLabel: 'Wait',
			errorLabel: 'Failed',
			retryLabel: 'Repeat',
			onapply
		});
		await settle();
		const chosen = () =>
			[...document.querySelectorAll('.sak-ms-chosen')].map((li) =>
				li.querySelector('.sak-ms-label')?.textContent?.trim()
			);
		expect(document.body.textContent).not.toContain('All');
		document.querySelector<HTMLInputElement>('.sak-ms-row input')!.click();
		flushSync();
		type('Bob', document.querySelector<HTMLInputElement>('input[type=search]')!);
		await settle(250);
		expect(document.querySelectorAll('.sak-ms-row')).toHaveLength(1);
		expect(chosen()).toEqual(['Zed', 'Ann']);
		[...document.querySelectorAll('button')]
			.find((b) => b.textContent?.trim() === 'Apply')!
			.click();
		expect(onapply).toHaveBeenCalledWith(['zed', 'ann']);
	});
});
