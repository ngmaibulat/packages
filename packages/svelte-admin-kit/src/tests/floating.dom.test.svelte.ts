import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount, type Component } from 'svelte';
import ContextMenu from '../lib/overlay/ContextMenu.svelte';
import Menu from '../lib/overlay/Menu.svelte';
import Popover from '../lib/overlay/Popover.svelte';

// jsdom has no Popover API, so these run on the `position: fixed` fallback; the
// top layer and the placement are checked in a browser by hand.

beforeAll(() => {
	expect('showPopover' in HTMLElement.prototype).toBe(false);
});

let mounted: Record<string, unknown>[] = [];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyComponent = Component<any, any, any>;

function show(component: AnyComponent, props: Record<string, unknown>, target?: Element) {
	const instance = mount(component, { target: target ?? document.body, props });
	mounted.push(instance);
	flushSync();
	return instance;
}

afterEach(async () => {
	await Promise.all(mounted.map((instance) => unmount(instance)));
	mounted = [];
	document.body.replaceChildren();
});

function find<T extends Element = HTMLElement>(selector: string): T {
	const found = document.querySelector<T>(selector);
	if (!found) throw new Error(`nothing matches ${selector}`);
	return found;
}

function key(name: string, target: Element = document.activeElement ?? document.body) {
	const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
	target.dispatchEvent(event);
	flushSync();
	return event;
}

function pressOn(target: Element) {
	target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
	flushSync();
}

function click(selector: string) {
	find(selector).click();
	flushSync();
}

const html = (markup: string) => createRawSnippet(() => ({ render: () => markup }));
const focused = () => document.activeElement?.textContent?.trim();
const panel = () => document.querySelector('.sak-float');

const items = [
	{ key: 'open', label: 'Open' },
	{ key: 'copy', label: 'Copy', disabled: true, hint: 'Nothing selected' },
	{ key: 'cut', label: 'Cut' },
	{ key: 'delete', label: 'Delete', tone: 'danger', separator: true }
];

describe('Popover', () => {
	const props = { label: 'Settings', children: html('<div><input id="in" /></div>') };

	it('opens and closes by its button, and keeps focus there', () => {
		const onclose = vi.fn();
		show(Popover, { ...props, onclose });
		const button = find('button');
		button.focus();
		click('button');
		expect(button.getAttribute('aria-expanded')).toBe('true');
		expect(find(`#${button.getAttribute('aria-controls')}`).getAttribute('role')).toBe('group');
		expect(document.activeElement).toBe(button);
		click('button');
		expect(panel()).toBeNull();
		expect(button.hasAttribute('aria-controls')).toBe(false);
		expect(onclose).toHaveBeenCalledTimes(1);
	});

	it('returns focus on Escape, but not on a press elsewhere', () => {
		document.body.innerHTML = '<p id="out">x</p>';
		show(Popover, props);
		click('button');
		find('#in').focus();
		expect(key('Escape').defaultPrevented).toBe(true);
		expect(panel()).toBeNull();
		expect(document.activeElement).toBe(find('button'));

		click('button');
		pressOn(find('#in'));
		expect(panel()).not.toBeNull();
		find('button').blur();
		pressOn(find('#out'));
		expect(panel()).toBeNull();
		expect(document.activeElement).toBe(document.body);
	});

	it('closes when focus leaves it', () => {
		document.body.innerHTML = '<button id="next">next</button>';
		const target = document.createElement('div');
		document.body.prepend(target);
		show(Popover, props, target);
		find('button').focus();
		click('button');
		find('#in').focus();
		flushSync();
		expect(panel()).not.toBeNull();
		find('#next').focus();
		flushSync();
		expect(panel()).toBeNull();
	});

	it('Escape closes only the newest panel', () => {
		const first = $state({ ...props, open: true });
		const second = $state({ ...props, open: true });
		show(Popover, first);
		show(Popover, second);
		expect(document.querySelectorAll('.sak-float')).toHaveLength(2);
		key('Escape');
		expect(document.querySelectorAll('.sak-float')).toHaveLength(1);
		key('Escape');
		expect(panel()).toBeNull();
		expect(key('Escape').defaultPrevented).toBe(false);
	});

	it('leaves Escape to a dialog opened over it', () => {
		show(Popover, { ...props, open: true });
		const dialog = document.createElement('dialog');
		dialog.open = true;
		dialog.innerHTML = '<button id="d">d</button>';
		document.body.append(dialog);
		// Focus moves without the panel seeing where to, as showModal() does it.
		find('#d').focus();
		expect(key('Escape').defaultPrevented).toBe(false);
	});
});

describe('Menu', () => {
	it('opens at the first item by click and ↓, at the last by ↑', () => {
		show(Menu, { label: 'Actions', items });
		const button = find('button');
		click('button');
		expect(button.getAttribute('aria-haspopup')).toBe('menu');
		expect(focused()).toBe('Open');
		key('Escape');
		expect(document.activeElement).toBe(button);
		key('ArrowDown');
		expect(focused()).toBe('Open');
		key('Escape');
		key('ArrowUp');
		expect(focused()).toBe('Delete');
	});

	it('moves with the keys, disabled items included', () => {
		show(Menu, { label: 'Actions', items });
		click('button');
		key('ArrowUp');
		expect(focused()).toBe('Delete');
		key('ArrowDown');
		expect(focused()).toBe('Open');
		key('ArrowDown');
		expect(focused()).toContain('Copy');
		const hint = document.activeElement?.getAttribute('aria-describedby');
		expect(find(`#${hint}`).textContent).toBe('Nothing selected');
		key('End');
		expect(focused()).toBe('Delete');
		key('Home');
		expect(focused()).toBe('Open');
		key('c');
		expect(focused()).toContain('Copy');
		key('u');
		expect(focused()).toBe('Cut');
	});

	it('chooses once, with focus already back on the button', () => {
		const seen: unknown[] = [];
		const onselect = vi.fn(() => seen.push(document.activeElement));
		show(Menu, { label: 'Actions', items, onselect });
		click('button');
		key('End');
		key('Enter');
		expect(onselect.mock.calls).toEqual([['delete']]);
		expect(seen).toEqual([find('button')]);
		expect(panel()).toBeNull();

		click('button');
		key(' ');
		expect(onselect).toHaveBeenLastCalledWith('open');
	});

	it('does nothing for a disabled item and stays open', () => {
		const onselect = vi.fn();
		show(Menu, { label: 'Actions', items, onselect });
		click('button');
		key('ArrowDown');
		key('Enter');
		click('[aria-disabled]');
		expect(onselect).not.toHaveBeenCalled();
		expect(panel()).not.toBeNull();
	});

	it('Tab closes it, and leaves the browser to move on from the button', () => {
		show(Menu, { label: 'Actions', items });
		click('button');
		expect(key('Tab').defaultPrevented).toBe(false);
		expect(panel()).toBeNull();
		expect(document.activeElement).toBe(find('button'));
	});

	it('closes when its own surroundings scroll, not when something else does', () => {
		const target = document.createElement('div');
		const other = document.createElement('div');
		document.body.append(target, other);
		show(Menu, { label: 'Actions', items }, target);
		click('button');
		other.dispatchEvent(new Event('scroll'));
		flushSync();
		expect(panel()).not.toBeNull();
		target.dispatchEvent(new Event('scroll'));
		flushSync();
		expect(panel()).toBeNull();
	});

	it('draws links, choices and headings', () => {
		const onselect = vi.fn();
		show(Menu, {
			label: 'Actions',
			onselect,
			items: [
				{ key: 'a', label: 'A', href: '#a', heading: 'Group' },
				{ key: 'b', label: 'B', checked: true },
				{ key: 'c', label: 'C', href: '#c', disabled: true }
			]
		});
		click('button');
		expect(find('[role=group]').getAttribute('aria-label')).toBe('Group');
		expect(find('[role=menuitemradio]').getAttribute('aria-checked')).toBe('true');
		expect(find('a[aria-disabled]').hasAttribute('href')).toBe(false);
		click('a[href="#a"]');
		expect(panel()).toBeNull();
		expect(onselect).not.toHaveBeenCalled();
	});

	it('leaves no listeners when it is removed while open', async () => {
		show(Menu, { label: 'Actions', items });
		// Svelte's own delegated listeners do not ask for the capture phase.
		const live: Record<string, number> = {};
		const count = (args: unknown[], by: number) => {
			if (args[2] !== true && args[0] !== 'resize') return;
			live[String(args[0])] = (live[String(args[0])] ?? 0) + by;
		};
		const spies = [document, window].flatMap((target) => {
			const { addEventListener: add, removeEventListener: remove } = target;
			return [
				vi.spyOn(target, 'addEventListener').mockImplementation((...args: unknown[]) => {
					count(args, 1);
					Reflect.apply(add, target, args);
				}),
				vi.spyOn(target, 'removeEventListener').mockImplementation((...args: unknown[]) => {
					count(args, -1);
					Reflect.apply(remove, target, args);
				})
			];
		});
		click('button');
		expect(live.keydown).toBe(1);
		await unmount(mounted.pop()!);
		expect(['keydown', 'pointerdown', 'scroll', 'resize'].map((type) => live[type])).toEqual([
			0, 0, 0, 0
		]);
		spies.forEach((spy) => spy.mockRestore());
	});
});

describe('ContextMenu', () => {
	it('returns focus and reports how it closed', () => {
		document.body.innerHTML = '<button id="row">row</button>';
		find('#row').focus();
		const calls: unknown[] = [];
		const props = {
			label: 'Row',
			items,
			x: 10,
			y: 20,
			onselect: (k: string) => calls.push(['select', k, document.activeElement?.id]),
			onclose: (chosen: boolean) => calls.push(['close', chosen])
		};
		show(ContextMenu, props);
		expect(focused()).toBe('Open');
		key('Escape');
		expect(document.activeElement?.id).toBe('row');
		find('[role=menuitem]').click();
		expect(calls).toEqual([
			['close', false],
			['close', true],
			['select', 'open', 'row']
		]);
		pressOn(document.body);
		expect(calls.at(-1)).toEqual(['close', false]);
	});
});
