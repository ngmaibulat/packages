import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, tick, unmount, type Component } from 'svelte';
import SelectionBar from '../lib/data/SelectionBar.svelte';
import SidePanel from '../lib/layout/SidePanel.svelte';

let mounted: Record<string, unknown>[] = [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function show(component: Component<any, any, any>, props: Record<string, unknown>) {
	const one = mount(component, { target: document.body, props }) as Record<string, unknown>;
	mounted.push(one);
	flushSync();
	return one;
}
const html = (text: string) => createRawSnippet(() => ({ render: () => text }));
let narrow = false;
let changed: (() => void) | undefined;

beforeEach(() => {
	narrow = false;
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			disconnect() {}
		}
	);
	vi.stubGlobal('matchMedia', () => ({
		get matches() {
			return narrow;
		},
		addEventListener: (_: string, run: () => void) => (changed = run),
		removeEventListener: () => {}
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

describe('SelectionBar', () => {
	const base = {
		countLabel: (n: number) => `Chosen ${n}`,
		label: 'Actions',
		clearLabel: 'Clear',
		idle: html('<input id="search">')
	};

	it('is absent at 0, but its live region is there already', () => {
		show(SelectionBar, { ...base, count: 0, onclear: () => {} });
		expect(document.querySelector('[role=toolbar]')).toBeNull();
		expect(document.querySelector('[role=status]')?.textContent).toBe('');
	});

	it('keeps the search row in the page, runs `more`, and says the number once', () => {
		const onmore = vi.fn();
		const more = [
			{ key: 'a', label: 'Archive' },
			{ key: 'b', label: 'Lock', disabledReason: 'Offline' }
		];
		show(SelectionBar, { ...base, count: 2, more, moreLabel: 'More', onmore, onclear: () => {} });
		expect(document.querySelector('#search')).not.toBeNull();
		expect(document.querySelector('[role=status]')?.textContent).toBe('Chosen 2');
		expect(document.querySelector('.sak-selbar-count')?.getAttribute('aria-hidden')).toBe('true');
		const press = (text: string) =>
			[...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!.click();
		press('Archive');
		press('Lock');
		expect(onmore.mock.calls).toEqual([['a']]);
	});

	it('gives the focus away after the choice is cleared', async () => {
		const list = document.body.appendChild(document.createElement('button'));
		const onclear = vi.fn();
		show(SelectionBar, { ...base, count: 1, onclear, focusAfter: () => list });
		document.querySelector<HTMLButtonElement>('[aria-label=Clear]')!.click();
		await tick();
		await tick();
		expect(onclear).toHaveBeenCalledOnce();
		expect(document.activeElement).toBe(list);
	});
});

describe('SidePanel', () => {
	const base = {
		title: 'Folders',
		hideLabel: 'Hide',
		closeLabel: 'Close',
		resizeLabel: 'Width',
		children: html('<p class="tree">tree</p>')
	};
	const edge = () => document.querySelector<HTMLElement>('[role=separator]')!;
	const press = (key: string, shiftKey = false) => {
		edge().dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
		flushSync();
		return edge().getAttribute('aria-valuenow');
	};

	it('changes its width with the keys, within the limits, and says each one', () => {
		const onresize = vi.fn();
		show(SidePanel, { ...base, width: 200, onresize });
		expect(press('ArrowRight')).toBe('216');
		expect(press('ArrowLeft', true)).toBe('180');
		expect(press('End')).toBe('480');
		expect(press('Home')).toBe('180');
		edge().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
		flushSync();
		expect(edge().getAttribute('aria-valuenow')).toBe('264');
		expect(onresize.mock.calls.map(([w]) => w)).toEqual([216, 180, 480, 180, 264]);
	});

	it('has the content once: at the side, or in the drawer', () => {
		const panel = show(SidePanel, base) as { toggle: () => void };
		const trees = () => document.querySelectorAll('.tree').length;
		expect(trees()).toBe(1);
		panel.toggle();
		flushSync();
		expect(trees()).toBe(0);
		narrow = true;
		changed!();
		flushSync();
		expect(document.querySelector('dialog')!.open).toBe(false);
		expect(trees()).toBe(1);
		panel.toggle();
		flushSync();
		expect(document.querySelector('dialog')!.open).toBe(true);
		expect(trees()).toBe(1);
		narrow = false;
		changed!();
		flushSync();
		expect(document.querySelector('dialog')).toBeNull();
	});
});
