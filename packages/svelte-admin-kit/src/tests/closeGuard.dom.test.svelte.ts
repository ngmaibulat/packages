import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, tick, unmount, type Component } from 'svelte';
import Dialog from '../lib/overlay/Dialog.svelte';
import Drawer from '../lib/overlay/Drawer.svelte';
import MultiSelectDialog from '../lib/overlay/MultiSelectDialog.svelte';
import Sheet from '../lib/overlay/Sheet.svelte';

let mounted: Record<string, unknown>[] = [];

beforeAll(() => {
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute('open', '');
	};
	HTMLDialogElement.prototype.close = function () {
		if (!this.open) return;
		this.removeAttribute('open');
		this.dispatchEvent(new Event('close'));
	};
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function show(component: Component<any, any, any>, props: Record<string, unknown>) {
	const state = $state<Record<string, unknown>>({
		open: true,
		title: 'Row',
		closeLabel: 'Close',
		children: createRawSnippet(() => ({ render: () => '<div><input /></div>' })),
		...props
	});
	mounted.push(mount(component, { target: document.body, props: state }));
	flushSync();
	return state;
}

afterEach(async () => {
	await Promise.all(mounted.map((instance) => unmount(instance)));
	mounted = [];
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

const dialog = () => document.querySelector('dialog') as HTMLDialogElement;
const x = () => document.querySelector<HTMLElement>('[aria-label="Close"]') as HTMLElement;
function escape(on: Element = dialog(), more: KeyboardEventInit = {}) {
	const event = new KeyboardEvent('keydown', {
		key: 'Escape',
		bubbles: true,
		cancelable: true,
		...more
	});
	on.dispatchEvent(event);
	return event;
}
function cancelEvent(on: Element = dialog(), bubbles = false) {
	const event = new Event('cancel', { cancelable: true, bubbles });
	on.dispatchEvent(event);
	return event;
}
function pressOutside() {
	dialog().dispatchEvent(new Event('pointerdown', { bubbles: true }));
	dialog().dispatchEvent(new MouseEvent('click', { bubbles: true }));
}
async function settle() {
	await tick();
	await new Promise((resolve) => setTimeout(resolve));
	flushSync();
}
function later() {
	let resolve!: (yes: boolean) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<boolean>((a, b) => ((resolve = a), (reject = b)));
	return { promise, resolve, reject };
}

describe.each([
	['Dialog', Dialog],
	['Drawer', Drawer],
	['Sheet', Sheet]
])('%s with onbeforeclose', (name, component) => {
	it('asks for ✕, the key and the back gesture, and stays open after a no', () => {
		const onbeforeclose = vi.fn(() => false);
		const onclose = vi.fn();
		show(component, { onbeforeclose, onclose });
		x().click();
		expect(escape().defaultPrevented).toBe(true);
		expect(escape().defaultPrevented).toBe(true);
		expect(cancelEvent().defaultPrevented).toBe(true);
		expect(onbeforeclose.mock.calls).toEqual([['close'], ['escape'], ['escape'], ['escape']]);
		expect(dialog().open).toBe(true);
		expect(onclose).not.toHaveBeenCalled();
	});

	it('closes once after a yes', () => {
		const onclose = vi.fn();
		const props = show(component, { onbeforeclose: () => true, onclose });
		x().click();
		expect(dialog().open).toBe(false);
		expect(props.open).toBe(false);
		expect(onclose).toHaveBeenCalledTimes(1);
	});

	it('asks one question at a time', async () => {
		const answer = later();
		const onbeforeclose = vi.fn(() => answer.promise);
		show(component, { onbeforeclose });
		x().click();
		x().click();
		escape();
		expect(onbeforeclose).toHaveBeenCalledTimes(1);
		answer.resolve(true);
		await settle();
		expect(dialog().open).toBe(false);
	});

	it('stays open when the question fails, and can be asked again', async () => {
		const answer = later();
		const onbeforeclose = vi.fn(() => answer.promise);
		show(component, { onbeforeclose });
		x().click();
		answer.reject(new Error('no'));
		await settle();
		expect(dialog().open).toBe(true);
		x().click();
		expect(onbeforeclose).toHaveBeenCalledTimes(2);
	});

	it('never asks when the program closes it, and drops a late answer', async () => {
		const answer = later();
		const onbeforeclose = vi.fn(() => answer.promise);
		const props = show(component, { onbeforeclose });
		x().click();
		props.open = false;
		flushSync();
		expect(dialog().open).toBe(false);
		props.open = true;
		flushSync();
		answer.resolve(true);
		await settle();
		expect(dialog().open).toBe(true);
		expect(onbeforeclose).toHaveBeenCalledTimes(1);
	});

	it('hears Escape while nothing in the window has the focus', () => {
		const onbeforeclose = vi.fn(() => false);
		show(component, { onbeforeclose });
		expect(escape(document.body).defaultPrevented).toBe(true);
		expect(onbeforeclose).toHaveBeenCalledTimes(1);
	});

	it('leaves an Escape that belongs to something else', () => {
		const onbeforeclose = vi.fn(() => false);
		show(component, { onbeforeclose });
		const inner = document.createElement('dialog');
		inner.setAttribute('open', '');
		dialog().append(inner);
		expect(escape(inner).defaultPrevented).toBe(false);
		escape(dialog(), { isComposing: true });
		const input = document.querySelector('input') as HTMLInputElement;
		input.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
		escape(input);
		// A file field that was cancelled is not the window.
		expect(cancelEvent(input, true).defaultPrevented).toBe(false);
		expect(onbeforeclose).not.toHaveBeenCalled();
	});

	it('without it, closes at once and leaves Escape to the browser', () => {
		show(component, {});
		expect(escape().defaultPrevented).toBe(false);
		expect(cancelEvent().defaultPrevented).toBe(false);
		x().click();
		expect(dialog().open).toBe(false);
	});

	it.runIf(name !== 'Dialog')('asks for a press outside', () => {
		const onbeforeclose = vi.fn(() => false);
		show(component, { onbeforeclose });
		pressOutside();
		expect(onbeforeclose).toHaveBeenCalledWith('outside');
		expect(dialog().open).toBe(true);
	});
});

describe('Dialog with onbeforeclose and oncancel', () => {
	it('asks oncancel only after a yes, only for Escape, and it can still say no', () => {
		const onbeforeclose = vi.fn(() => false);
		const oncancel = vi.fn((event: Event) => event.preventDefault());
		const props = show(Dialog, { onbeforeclose, oncancel });
		escape();
		expect(oncancel).not.toHaveBeenCalled();
		props.onbeforeclose = () => true;
		flushSync();
		escape();
		expect(oncancel).toHaveBeenCalledTimes(1);
		expect(dialog().open).toBe(true);
		x().click();
		expect(oncancel).toHaveBeenCalledTimes(1);
		expect(dialog().open).toBe(false);
	});
});

describe('MultiSelectDialog with onbeforeclose', () => {
	const props = {
		items: [
			{ id: 'a', label: 'A' },
			{ id: 'b', label: 'B' }
		],
		selected: ['a'],
		searchLabel: 'Search',
		resultsHeading: 'All',
		selectedHeading: (n: number) => `Selected ${n}`,
		emptyResults: '-',
		emptySelected: '-',
		moreResults: String,
		removeLabel: (l: string) => `Remove ${l}`,
		applyLabel: 'Apply',
		cancelLabel: 'Cancel',
		onapply: () => {}
	};
	const button = (text: string) =>
		[...document.querySelectorAll('button')].find(
			(b) => b.textContent?.trim() === text
		) as HTMLElement;

	it('asks only about a changed choice, for ✕ and for Cancel', async () => {
		const onbeforeclose = vi.fn(() => false);
		show(MultiSelectDialog, { ...props, onbeforeclose });
		document.querySelectorAll<HTMLElement>('input[type=checkbox]')[1].click();
		flushSync();
		x().click();
		button('Cancel').click();
		await settle();
		expect(onbeforeclose).toHaveBeenCalledTimes(2);
		expect(dialog().open).toBe(true);
		document.querySelectorAll<HTMLElement>('input[type=checkbox]')[1].click();
		flushSync();
		button('Cancel').click();
		await settle();
		expect(onbeforeclose).toHaveBeenCalledTimes(2);
		expect(dialog().open).toBe(false);
	});
});
