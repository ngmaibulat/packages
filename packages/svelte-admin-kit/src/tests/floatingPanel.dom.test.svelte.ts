import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount, type Component } from 'svelte';
import Button from '../lib/controls/Button.svelte';
import Toolbar from '../lib/controls/Toolbar.svelte';
import FloatingPanel from '../lib/overlay/FloatingPanel.svelte';
import Menu from '../lib/overlay/Menu.svelte';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyComponent = Component<any, any, any>;
let mounted: Record<string, unknown>[] = [];

function show(component: AnyComponent, props: Record<string, unknown>, target?: Element) {
	const instance = mount(component, { target: target ?? document.body, props });
	mounted.push(instance);
	flushSync();
	return instance;
}
const html = (markup: string) => createRawSnippet(() => ({ render: () => markup }));
const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const panel = () => document.querySelector<HTMLElement>('.sak-floating-panel');
const tip = () => document.querySelector<HTMLElement>('.sak-reason');
function key(name: string) {
	const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
	(document.activeElement ?? document.body).dispatchEvent(event);
	flushSync();
	return event;
}
function send(target: Element, type: string, init: Record<string, unknown> = {}) {
	const event = new MouseEvent(type, { bubbles: true, cancelable: true });
	target.dispatchEvent(Object.assign(event, init));
	flushSync();
	return event;
}

let phone = false;
beforeEach(() => {
	phone = false;
	window.matchMedia = ((query: string) => ({
		matches: phone,
		media: query
	})) as unknown as typeof window.matchMedia;
	HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
		this.open = true;
	};
	HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
		this.open = false;
		this.dispatchEvent(new Event('close'));
	};
	document.body.innerHTML = '<button id="mark">mark</button><p id="out">x</p>';
});
afterEach(async () => {
	vi.useRealTimers();
	await Promise.all(mounted.map((instance) => unmount(instance)));
	mounted = [];
	document.body.replaceChildren();
});

describe('FloatingPanel', () => {
	const props = {
		open: true,
		ariaLabel: 'Footnote',
		children: html('<div><input id="in" /></div>')
	};

	it('moves the focus in, and gives it back on Escape', () => {
		const onclose = vi.fn();
		find('#mark').focus();
		show(FloatingPanel, { ...props, anchor: find('#mark'), onclose });
		expect(document.activeElement).toBe(find('#in'));
		expect(panel()?.getAttribute('role')).toBe('dialog');
		expect(key('Escape').defaultPrevented).toBe(true);
		expect(panel()).toBeNull();
		expect(onclose).toHaveBeenCalledExactlyOnceWith('escape');
		expect(document.activeElement).toBe(find('#mark'));
	});

	it('leaves the focus alone with focus="keep"', () => {
		find('#mark').focus();
		show(FloatingPanel, { ...props, anchor: { x: 5, y: 5 }, focus: 'keep' });
		expect(document.activeElement).toBe(find('#mark'));
		expect(panel()?.getAttribute('role')).toBe('group');
	});

	it('closes on a press outside, not on one at the anchor', () => {
		show(FloatingPanel, { ...props, anchor: find('#mark') });
		send(find('#mark'), 'pointerdown');
		expect(panel()).not.toBeNull();
		send(find('#out'), 'pointerdown');
		expect(panel()).toBeNull();
	});

	it('closes when its anchor leaves the page', async () => {
		const onclose = vi.fn();
		show(FloatingPanel, { ...props, anchor: find('#mark'), onclose });
		find('#mark').remove();
		await Promise.resolve();
		flushSync();
		expect(panel()).toBeNull();
		expect(onclose).toHaveBeenCalledExactlyOnceWith('removed');
	});

	it('closes when the variable of its anchor is emptied', () => {
		const onclose = vi.fn();
		const live = $state<{ anchor: Element | undefined }>({ anchor: find('#mark') });
		show(FloatingPanel, {
			...props,
			get anchor() {
				return live.anchor;
			},
			onclose
		});
		live.anchor = undefined;
		flushSync();
		expect(panel()).toBeNull();
		expect(onclose).toHaveBeenCalledExactlyOnceWith('removed');
	});

	it('asks a function for the place again, and hides while there is none', () => {
		let rect: { top: number; bottom: number; left: number; right: number } | null = {
			top: 10,
			bottom: 20,
			left: 30,
			right: 60
		};
		show(FloatingPanel, { ...props, anchor: () => rect });
		expect(panel()?.style.left).toBe('30px');
		rect = null;
		window.dispatchEvent(new Event('scroll'));
		expect(panel()?.style.visibility).toBe('hidden');
		rect = { top: 10, bottom: 20, left: 90, right: 95 };
		window.dispatchEvent(new Event('scroll'));
		expect(panel()?.style.visibility).toBe('');
		expect(panel()?.style.left).toBe('90px');
	});

	it('closeOnMove closes; persistent leaves Escape and presses to the page', () => {
		const onclose = vi.fn();
		show(FloatingPanel, { ...props, anchor: { x: 5, y: 5 }, closeOnMove: true, onclose });
		window.dispatchEvent(new Event('resize'));
		flushSync();
		expect(onclose).toHaveBeenCalledExactlyOnceWith('moved');
		show(FloatingPanel, { ...props, anchor: { x: 5, y: 5 }, persistent: true });
		expect(key('Escape').defaultPrevented).toBe(false);
		send(find('#out'), 'pointerdown');
		expect(panel()).not.toBeNull();
	});

	it('is a sheet on a phone', () => {
		phone = true;
		show(FloatingPanel, {
			...props,
			anchor: find('#mark'),
			sheetOnPhone: true,
			closeLabel: 'Close'
		});
		expect(panel()).toBeNull();
		expect(find('.sak-sheet h2').textContent).toBe('Footnote');
		expect(find('.sak-sheet #in')).not.toBeNull();
	});
});

describe('disabledReason', () => {
	const children = html('<b>Save</b>');

	it('changes nothing in the page without a reason', () => {
		const markup = (props: Record<string, unknown>) => {
			const box = document.body.appendChild(document.createElement('div'));
			show(Button, { children, ...props }, box);
			return box.innerHTML.replace(/<!--.*?-->/g, '');
		};
		expect(markup({ disabledReason: '' })).toBe(markup({}));
		expect(markup({})).toMatch(
			/^<button type="button" class="sak-btn sak-btn-secondary sak-btn-md sak-btn-fill-outline [^"]*"> <b>Save<\/b><\/button>$/
		);
		expect(markup({ disabled: true })).toContain('disabled=""');
	});

	it('keeps the focus, runs nothing, and is described by the reason', () => {
		const onclick = vi.fn();
		show(Button, { children, onclick, disabledReason: 'Choose a file', id: 'b' });
		const button = find('#b') as HTMLButtonElement;
		expect(button.disabled).toBe(false);
		expect(button.getAttribute('aria-disabled')).toBe('true');
		expect(document.getElementById(button.getAttribute('aria-describedby')!)?.textContent).toBe(
			'Choose a file'
		);
		button.focus();
		flushSync();
		expect(tip()?.textContent).toBe('Choose a file');
		button.click();
		expect(onclick).not.toHaveBeenCalled();
		key('Escape');
		expect(tip()).toBeNull();
		expect(document.activeElement).toBe(button);
	});

	it('never sends the form, a link has no address, and loading is plain disabled', () => {
		const form = document.body.appendChild(document.createElement('form'));
		const onsubmit = vi.fn((event: Event) => event.preventDefault());
		form.addEventListener('submit', onsubmit);
		show(Button, { children, type: 'submit', disabledReason: 'Fill in the name' }, form);
		form.querySelector('button')!.click();
		expect(onsubmit).not.toHaveBeenCalled();
		show(Button, { children, href: '/x', disabledReason: 'No', id: 'l' });
		expect(find('#l').tagName).toBe('BUTTON');
		show(Button, { children, loading: true, disabledReason: 'No', id: 'w' });
		expect((find('#w') as HTMLButtonElement).disabled).toBe(true);
	});

	it('comes 300 ms after the mouse, and goes with it', () => {
		vi.useFakeTimers();
		show(Button, { children, disabledReason: 'Choose a file', id: 'b' });
		send(find('#b'), 'pointerenter', { pointerType: 'mouse' });
		vi.advanceTimersByTime(299);
		flushSync();
		expect(tip()).toBeNull();
		vi.advanceTimersByTime(1);
		flushSync();
		expect(tip()).not.toBeNull();
		send(find('#b'), 'pointerleave', { pointerType: 'mouse' });
		expect(tip()).toBeNull();
	});

	it('works in a toolbar and a menu', () => {
		const onselect = vi.fn();
		const items = [{ key: 'undo', label: 'Undo', disabledReason: 'Nothing to undo' }];
		show(Toolbar, {
			items,
			label: 'Tools',
			onselect,
			icon: createRawSnippet(() => ({ render: () => '<i></i>' }))
		});
		const tool = find('.sak-toolbar button');
		expect(tool.getAttribute('aria-disabled')).toBe('true');
		tool.click();
		flushSync();
		expect(tip()?.textContent).toBe('Nothing to undo');
		show(Menu, { label: 'More', items, onselect });
		[...document.querySelectorAll<HTMLElement>('button')]
			.find((b) => b.textContent?.trim() === 'More')!
			.click();
		flushSync();
		const item = find('[role="menuitem"]');
		expect(item.textContent).toContain('Nothing to undo');
		item.click();
		expect(onselect).not.toHaveBeenCalled();
	});
});
