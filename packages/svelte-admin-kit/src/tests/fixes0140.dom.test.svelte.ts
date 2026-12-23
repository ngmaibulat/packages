import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, tick, unmount, type Component } from 'svelte';
import Button from '../lib/controls/Button.svelte';
import ChipList from '../lib/controls/ChipList.svelte';
import FileDropzone from '../lib/controls/FileDropzone.svelte';
import TabNav from '../lib/controls/TabNav.svelte';
import TextInput from '../lib/controls/TextInput.svelte';
import RecordCard from '../lib/data/RecordCard.svelte';
import Tr from '../lib/data/Tr.svelte';
import Toast from '../lib/feedback/Toast.svelte';
import ConfirmDialog from '../lib/overlay/ConfirmDialog.svelte';
import Dialog from '../lib/overlay/Dialog.svelte';
import Drawer from '../lib/overlay/Drawer.svelte';
import RichTextEditor from '../lib/richtext/RichTextEditor.svelte';

// 0.14.0: the findings of the 2026-12 audit, each as the user met it.

beforeAll(() => {
	// jsdom has no ResizeObserver and no modal dialogs.
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			disconnect() {}
		}
	);
	HTMLDialogElement.prototype.showModal = function () {
		this.open = true;
	};
	HTMLDialogElement.prototype.close = function () {
		if (!this.open) return;
		this.open = false;
		this.dispatchEvent(new Event('close'));
	};
});

let mounted: Record<string, unknown>[] = [];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function show(component: Component<any, any, any>, props: Record<string, unknown>) {
	const instance = mount(component, { target: document.body, props });
	mounted.push(instance);
	flushSync();
	return instance;
}

afterEach(async () => {
	vi.useRealTimers();
	await Promise.all(mounted.map((instance) => unmount(instance)));
	mounted = [];
	document.body.replaceChildren();
});

function find<T extends Element = HTMLElement>(selector: string): T {
	const found = document.querySelector<T>(selector);
	if (!found) throw new Error(`nothing matches ${selector}`);
	return found;
}

const html = (markup: string) => createRawSnippet(() => ({ render: () => markup }));

function press(from: Element, to: Element) {
	from.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
	to.dispatchEvent(new MouseEvent('click', { bubbles: true }));
	flushSync();
}

describe('TextInput type="number"', () => {
	function type(text: string) {
		const input = find<HTMLInputElement>('input');
		input.value = text;
		input.dispatchEvent(new Event('input', { bubbles: true }));
		flushSync();
		return input;
	}

	it('leaves the typed text alone while it still means the value', () => {
		show(TextInput, { type: 'number', value: 1.05 });
		expect(type('1.0').value).toBe('1.0');
		expect(type('1.07').value).toBe('1.07');
	});

	it('shows a number the parent sets', () => {
		const props = $state({ type: 'number', value: 1 as number | string });
		show(TextInput, props);
		type('2.0');
		props.value = 7;
		flushSync();
		expect(find<HTMLInputElement>('input').value).toBe('7');
	});
});

describe('Toast', () => {
	it('still closes by itself after an earlier one was closed with the mouse', () => {
		vi.useFakeTimers();
		const onclose = vi.fn();
		const props = $state({
			open: true,
			message: 'a',
			closeLabel: 'Close',
			duration: 1000,
			onclose
		});
		show(Toast, props);
		find('.sak-toast').dispatchEvent(new MouseEvent('pointerenter'));
		find('.sak-toast-x').click();
		flushSync();
		props.open = true;
		flushSync();
		vi.advanceTimersByTime(1100);
		expect(onclose.mock.calls).toEqual([['dismiss'], ['timeout']]);
	});
});

describe('Drawer and ConfirmDialog', () => {
	it('Drawer closes once, and only for a press that began on the scrim', () => {
		const onclose = vi.fn();
		show(Drawer, {
			open: true,
			closeLabel: 'Close',
			onclose,
			children: html('<p id="text">text</p>')
		});
		const dialog = find('dialog');

		press(find('#text'), dialog);
		expect(onclose).not.toHaveBeenCalled();
		press(dialog, dialog);
		expect(onclose).toHaveBeenCalledTimes(1);
	});

	it('Drawer: ✕ reports one close', () => {
		const onclose = vi.fn();
		show(Drawer, { open: true, closeLabel: 'Close', onclose, children: html('<p>text</p>') });
		find('.sak-drawer-x').click();
		flushSync();
		expect(onclose).toHaveBeenCalledTimes(1);
	});

	it.each(['dialog', 'alert'])('ConfirmDialog (%s) survives selecting its text', (layout) => {
		const onclose = vi.fn();
		show(ConfirmDialog, { open: true, title: 'Sure?', body: 'b', layout, onclose, onConfirm() {} });
		const dialog = find('dialog');

		press(find('.sak-confirm-text'), dialog);
		expect(onclose).not.toHaveBeenCalled();
		press(dialog, dialog);
		expect(onclose).toHaveBeenCalledTimes(1);
	});

	it('Dialog is named by its title', () => {
		show(Dialog, { open: true, title: 'Settings', children: html('<p>x</p>') });
		const id = find('dialog').getAttribute('aria-labelledby');
		expect(document.getElementById(id!)?.textContent).toBe('Settings');
	});
});

describe('FileDropzone', () => {
	it.each([{ disabled: true }, { busy: true }])('swallows a dropped file while %o', (props) => {
		const onselect = vi.fn();
		show(FileDropzone, { ...props, onselect });
		for (const type of ['dragover', 'drop']) {
			const event = new Event(type, { bubbles: true, cancelable: true });
			const files = [new File(['x'], 'x.txt')];
			Object.assign(event, { dataTransfer: { types: ['Files'], files } });
			find('.sak-drop').dispatchEvent(event);
			expect(event.defaultPrevented, type).toBe(true);
		}
		expect(onselect).not.toHaveBeenCalled();
	});
});

describe('Button with href', () => {
	it('runs onclick', () => {
		const onclick = vi.fn((event: MouseEvent) => event.preventDefault());
		show(Button, { href: '/x', onclick, children: html('<span>go</span>') });
		find('a').click();
		expect(onclick).toHaveBeenCalledTimes(1);
	});

	it('goes nowhere when disabled', () => {
		const onclick = vi.fn();
		show(Button, { href: '/x', disabled: true, onclick, children: html('<span>go</span>') });
		find('a').click();
		expect(onclick).not.toHaveBeenCalled();
		expect(find('a').hasAttribute('href')).toBe(false);
		expect(find('a').getAttribute('role')).toBe('link');
	});
});

describe('RecordCard', () => {
	it('keeps an action apart from the card', () => {
		const onclick = vi.fn();
		show(RecordCard, {
			title: 'one',
			onclick,
			actions: html('<button id="delete">delete</button>')
		});
		expect(document.querySelector('button button')).toBeNull();
		find('#delete').click();
		expect(onclick).not.toHaveBeenCalled();
		find('.sak-record-open').click();
		expect(onclick).toHaveBeenCalledTimes(1);
	});
});

describe('ChipList', () => {
	it('shows a repeated value and removes only the chip that was pressed', () => {
		const props = $state({
			values: ['a', 'b', 'a'],
			addLabel: 'Add',
			removeLabel: (value: string) => `Remove ${value}`
		});
		show(ChipList, props);
		const remove = document.querySelectorAll<HTMLButtonElement>('[aria-label="Remove a"]');
		expect(remove).toHaveLength(2);
		remove[1].click();
		flushSync();
		expect(document.querySelectorAll('.sak-chips > li')).toHaveLength(2);
	});
});

describe('keyboard', () => {
	it('a clickable Tr opens with Enter and Space, but not from a control inside it', () => {
		const onclick = vi.fn();
		show(Tr, { onclick, children: html('<td><input /></td>') });
		const row = find('tr');
		expect(row.tabIndex).toBe(0);
		for (const key of ['Enter', ' ', 'x'])
			row.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
		expect(onclick).toHaveBeenCalledTimes(2);
		find('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(onclick).toHaveBeenCalledTimes(2);
	});

	it('TabNav without a value can be reached with Tab', () => {
		const tabs = [
			{ key: 'a', label: 'A', disabled: true },
			{ key: 'b', label: 'B' },
			{ key: 'c', label: 'C' }
		];
		show(TabNav, { mode: 'tabs', tabs });
		const stops = Array.from(document.querySelectorAll<HTMLElement>('[role=tab]'));
		expect(stops.map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);
	});
});

describe('RichTextEditor', () => {
	const doc = (...content: object[]) => JSON.stringify({ type: 'doc', content });
	const text = (value: string) => ({ type: 'paragraph', content: [{ type: 'text', text: value }] });
	const box = () => find('.ProseMirror');

	it('does not save over content it cannot load', async () => {
		const onChange = vi.fn();
		const onContentError = vi.fn();
		const props = $state({ value: doc({ type: 'mystery' }), onChange, onContentError });
		show(RichTextEditor, props);
		await tick();
		expect(onContentError).toHaveBeenCalledTimes(1);
		expect(find('[role=alert]').textContent).toContain('cannot be displayed');
		expect(box().getAttribute('contenteditable')).toBe('false');
		expect(document.querySelector('.rt-toolbar')).toBeNull();

		props.value = doc(text('fine'));
		flushSync();
		await tick();
		expect(box().textContent).toBe('fine');
		expect(box().getAttribute('contenteditable')).toBe('true');
		expect(document.querySelector('[role=alert]')).toBeNull();
		expect(onChange).not.toHaveBeenCalled();
	});

	it('does not report a value or an `editable` set by the parent', async () => {
		const onChange = vi.fn();
		const props = $state({ value: doc(text('one')), onChange, editable: true });
		show(RichTextEditor, props);
		expect(box().textContent).toBe('one');
		props.value = '';
		flushSync();
		props.editable = false;
		flushSync();
		await tick();
		expect(box().textContent).toBe('');
		expect(onChange).not.toHaveBeenCalled();
	});

	it('has an accessible name', () => {
		show(RichTextEditor, { value: '', onChange() {}, ariaLabel: 'Description' });
		expect(box().getAttribute('aria-label')).toBe('Description');
		expect(box().getAttribute('role')).toBe('textbox');
	});

	const image = doc({ type: 'image', attrs: { src: '/a.png', width: 100 } });

	function drag() {
		const at = (type: string, clientX: number) =>
			new MouseEvent(type, { clientX, bubbles: true, cancelable: true });
		find('.rt-image-resize-handle').dispatchEvent(at('pointerdown', 0));
		window.dispatchEvent(at('pointermove', 90));
		window.dispatchEvent(at('pointerup', 90));
	}

	it('keeps the uploaded URL when the image is resized', async () => {
		URL.createObjectURL = () => 'blob:temp';
		URL.revokeObjectURL = () => {};
		const onChange = vi.fn();
		const uploadImage = async () => ({ id: '1', url: '/real.png' });
		show(RichTextEditor, { value: '', onChange, uploadImage });

		const input = find<HTMLInputElement>('input[type=file]');
		const files = [new File(['x'], 'x.png', { type: 'image/png' })];
		Object.defineProperty(input, 'files', { value: files });
		input.dispatchEvent(new Event('change', { bubbles: true }));
		await vi.waitFor(() =>
			expect(find<HTMLImageElement>('.rt-image-wrap img').src).toMatch(/real/)
		);

		drag();
		const saved = JSON.stringify(JSON.parse(onChange.mock.lastCall![0]));
		expect(saved).toContain('"src":"/real.png"');
		expect(saved).toContain('"width":90');
		expect(saved).not.toContain('blob:');
		expect(saved).not.toContain('"uploading":true');
	});

	it('never brings the temporary URL back with undo or redo', async () => {
		URL.createObjectURL = () => 'blob:temp';
		URL.revokeObjectURL = () => {};
		const onChange = vi.fn();
		const press = async (title: string) => {
			find(`button[title="${title}"]`).click();
			flushSync();
			await tick();
			flushSync();
		};
		const images = () =>
			[...document.querySelectorAll<HTMLImageElement>('.rt-image-wrap img')].map((img) => [
				img.getAttribute('src'),
				img.getAttribute('width')
			]);
		const pick = (input: HTMLInputElement) => {
			const files = [new File(['x'], 'x.png', { type: 'image/png' })];
			Object.defineProperty(input, 'files', { value: files, configurable: true });
			input.dispatchEvent(new Event('change', { bubbles: true }));
		};

		let finish: (result: { id: string; url: string }) => void = () => {};
		const uploadImage = () => new Promise<{ id: string; url: string }>((r) => (finish = r));
		show(RichTextEditor, { value: '', onChange, uploadImage });

		// Resized during the upload, and the resize undone after it.
		pick(find<HTMLInputElement>('input[type=file]'));
		// Changes within half a second are one undo step; this has to be two.
		await new Promise((resolve) => setTimeout(resolve, 600));
		drag();
		finish({ id: '1', url: '/real.png' });
		await vi.waitFor(() => expect(images()).toEqual([['/real.png', '90']]));
		await press('Undo');
		expect(images()).toEqual([['/real.png', null]]);
		expect(onChange.mock.lastCall![0]).not.toContain('blob:');
		await press('Redo');
		expect(images()).toEqual([['/real.png', '90']]);
		expect(onChange.mock.lastCall![0]).not.toContain('blob:');
	});

	it('uses the real URL when an image comes back after its upload ended', async () => {
		URL.createObjectURL = () => 'blob:temp';
		URL.revokeObjectURL = () => {};
		const onChange = vi.fn();
		let finish: (result: { id: string; url: string }) => void = () => {};
		const uploadImage = () => new Promise<{ id: string; url: string }>((r) => (finish = r));
		show(RichTextEditor, { value: '', onChange, uploadImage });

		const input = find<HTMLInputElement>('input[type=file]');
		const files = [new File(['x'], 'x.png', { type: 'image/png' })];
		Object.defineProperty(input, 'files', { value: files });
		input.dispatchEvent(new Event('change', { bubbles: true }));
		await tick();
		flushSync();
		find('button[title="Undo"]').click();
		expect(document.querySelector('.rt-image-wrap')).toBeNull();
		finish({ id: '1', url: '/real.png' });
		await new Promise((resolve) => setTimeout(resolve, 10));
		flushSync();
		find('button[title="Redo"]').click();
		await vi.waitFor(() =>
			expect(find('.rt-image-wrap img').getAttribute('src')).toBe('/real.png')
		);
		expect(onChange.mock.lastCall![0]).not.toContain('blob:');
		expect(onChange.mock.lastCall![0]).not.toContain('"uploading":true');
	});

	it('does not resize an image while read-only', () => {
		const onChange = vi.fn();
		show(RichTextEditor, { value: image, onChange, editable: false });
		drag();
		expect(onChange).not.toHaveBeenCalled();
	});
});
