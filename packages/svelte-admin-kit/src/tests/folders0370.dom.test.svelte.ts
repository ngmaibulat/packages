import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, tick, unmount, type Component } from 'svelte';
import FolderSidebar from '../lib/layout/FolderSidebar.svelte';
import FolderPickerDialog from '../lib/overlay/FolderPickerDialog.svelte';

let mounted: Record<string, unknown>[] = [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function show(component: Component<any, any, any>, props: Record<string, unknown>) {
	mounted.push(mount(component, { target: document.body, props }));
	flushSync();
}

beforeEach(() => {
	localStorage.clear();
	vi.stubGlobal('matchMedia', () => ({
		matches: false,
		addEventListener() {},
		removeEventListener() {}
	}));
	vi.stubGlobal('CSS', { escape: (s: string) => s.replace(/:/g, '\\:') });
});
afterEach(async () => {
	await Promise.all(mounted.map((one) => unmount(one)));
	mounted = [];
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

const folder = (id: string, parentId: string | null = null, more = {}) => ({
	...{ id, name: id.toUpperCase(), parentId, position: 0 },
	...more
});
const item = (id: string, folderId: string | null, more = {}) => ({
	...{ id, folderId, label: id, href: `/i/${id}` },
	...more
});
const labels = {
	tree: 'Folders',
	root: 'All',
	hide: 'Hide',
	show: 'Show',
	shortcut: 'Ctrl+B',
	resize: 'Width',
	menu: 'Actions',
	empty: 'Nothing yet'
};
const base = (more = {}) => ({
	folders: [folder('a'), folder('b', 'a'), folder('c')],
	items: [item('one', 'a', { tag: 'T-1' }), item('two', null)],
	labels,
	folderHref: (id: string | null) => (id ? `/f/${id}` : '/f'),
	menuFor: () => [{ key: 'new', label: 'New' }],
	onmenu: vi.fn(),
	children: createRawSnippet(() => ({ render: () => '<p>content</p>' })),
	...more
});
const rows = () => [...document.querySelectorAll<HTMLAnchorElement>('[role=treeitem]')];
const keys = () => rows().map((r) => r.dataset.key);
const row = (key: string) => rows().find((r) => r.dataset.key === key)!;
async function press(key: string, more: KeyboardEventInit = {}) {
	document
		.querySelector('[role=tree]')!
		.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }));
	flushSync();
	await tick();
}

describe('FolderSidebar', () => {
	it('is a tree with one tab stop, and folders are closed at first', () => {
		show(FolderSidebar, base());
		expect(keys()).toEqual(['root', 'f:a', 'f:c', 'i:two']);
		expect(rows().filter((r) => r.tabIndex === 0)).toHaveLength(1);
		expect(row('f:a').getAttribute('aria-expanded')).toBe('false');
		expect(row('root').hasAttribute('aria-expanded')).toBe(false);
		expect(document.querySelector('[role=tree]')!.getAttribute('aria-label')).toBe('Folders');
	});

	it('is walked and opened with the keyboard', async () => {
		show(FolderSidebar, base());
		await press('ArrowDown');
		expect(document.activeElement).toBe(row('f:a'));
		await press('ArrowRight');
		expect(keys()).toEqual(['root', 'f:a', 'f:b', 'i:one', 'f:c', 'i:two']);
		await press('ArrowRight');
		expect(document.activeElement).toBe(row('f:b'));
		await press('ArrowLeft');
		expect(document.activeElement).toBe(row('f:a'));
		await press('End');
		expect(document.activeElement).toBe(row('i:two'));
		await press('Home');
		expect(document.activeElement).toBe(row('root'));
	});

	it('Enter clicks the link, or calls `onopen`', async () => {
		show(FolderSidebar, base({ linkAttributes: { 'data-router': 'x' } }));
		const clicked = vi.fn((e: Event) => e.preventDefault());
		row('root').addEventListener('click', clicked);
		await press('Enter');
		expect(clicked).toHaveBeenCalledTimes(1);
		expect(row('root').dataset.router).toBe('x');

		await Promise.all(mounted.splice(0).map((one) => unmount(one)));
		const onopen = vi.fn();
		show(FolderSidebar, base({ onopen }));
		await press('End');
		await press('Enter');
		expect(onopen).toHaveBeenCalledExactlyOnceWith('/i/two');
	});

	it('opens the way to the current item and marks it', () => {
		show(FolderSidebar, base({ items: [item('deep', 'b')], currentItemId: 'deep' }));
		expect(row('i:deep').getAttribute('aria-current')).toBe('page');
		expect(row('i:deep').tabIndex).toBe(0);
		expect(row('i:deep').getAttribute('aria-level')).toBe('4');
	});

	it('the menu says what it was opened on', async () => {
		const onmenu = vi.fn();
		show(FolderSidebar, base({ onmenu }));
		await press('ArrowDown');
		await press('F10', { shiftKey: true });
		const entry = document.querySelector<HTMLElement>('[role=menuitem]')!;
		expect(entry.textContent).toContain('New');
		entry.click();
		flushSync();
		expect(onmenu).toHaveBeenCalledWith('new', { kind: 'folder', id: 'a' });
	});

	it('an empty list means no menu', async () => {
		show(FolderSidebar, base({ menuFor: () => [] }));
		await press('ContextMenu');
		expect(document.querySelector('[role=menu]')).toBeNull();
	});

	it('the shortcut hides it and the device keeps that, but not while a person types', async () => {
		show(FolderSidebar, base({ storageKey: 'files' }));
		const input = document.body.appendChild(document.createElement('input'));
		const shortcut = (target: EventTarget) => {
			target.dispatchEvent(
				new KeyboardEvent('keydown', {
					...{ key: 'b', code: 'KeyB', ctrlKey: true },
					...{ bubbles: true, cancelable: true }
				})
			);
			flushSync();
		};
		shortcut(input);
		expect(document.querySelector('[role=tree]')).not.toBeNull();
		shortcut(document.body);
		expect(document.querySelector('[role=tree]')).toBeNull();
		await tick();
		expect(JSON.parse(localStorage.getItem('files')!).open).toBe(false);
	});

	it('without a key nothing is stored, without a shortcut there is none', () => {
		show(FolderSidebar, base({ labels: { ...labels, shortcut: undefined } }));
		row('f:a').querySelector<HTMLElement>('[role=presentation]')!.click();
		flushSync();
		expect(row('f:a').getAttribute('aria-expanded')).toBe('true');
		expect(localStorage).toHaveLength(0);
		expect(document.querySelector('kbd')).toBeNull();
	});

	it('`collapsed` hides it here, and the device does not hear of it', () => {
		localStorage.setItem('files', JSON.stringify({ open: true, width: 300, expanded: ['a'] }));
		show(FolderSidebar, base({ storageKey: 'files', collapsed: true }));
		expect(document.querySelector('[role=tree]')).toBeNull();
		[...document.querySelectorAll('button')].find((b) => b.textContent!.includes('Show'))!.click();
		flushSync();
		expect(keys()).toContain('f:b');
		expect(JSON.parse(localStorage.getItem('files')!).open).toBe(true);
	});

	it('a folder with nothing in it is pale, one with a page leads to it', () => {
		show(
			FolderSidebar,
			base({ folders: [folder('a'), folder('c'), folder('p', null, { href: '/p' })] })
		);
		expect(row('f:c').className).toContain('sak-folders-pale');
		expect(row('f:a').className).not.toContain('sak-folders-pale');
		expect(row('f:p').className).not.toContain('sak-folders-pale');
		expect(row('f:p').getAttribute('href')).toBe('/p');
	});

	it('says so when there is nothing', () => {
		show(FolderSidebar, base({ folders: [], items: [] }));
		expect(document.body.textContent).toContain('Nothing yet');
	});
});

describe('FolderSidebar, one order of folders and items (0.39.0)', () => {
	const mixedBase = (more = {}) =>
		base({
			mixed: true,
			folders: [
				folder('a', null, { position: 1 }),
				folder('b', 'a'),
				folder('c', null, { position: 3 })
			],
			items: [item('one', null, { position: 0 }), item('two', null, { position: 2 })],
			canDrag: () => true,
			labels: { ...labels, placed: (n: string, at: number, of: number) => `${n}, ${at} of ${of}` },
			...more
		});

	it('draws both by their position', () => {
		show(FolderSidebar, mixedBase());
		expect(keys()).toEqual(['root', 'i:one', 'f:a', 'i:two', 'f:c']);
	});

	it('Alt and an arrow move the row, say so, and keep the focus', async () => {
		const onplace = vi.fn(async () => true);
		show(FolderSidebar, mixedBase({ onplace, currentItemId: 'two' }));
		await press('ArrowDown', { altKey: true });
		expect(onplace).toHaveBeenLastCalledWith(
			{ kind: 'item', id: 'two' },
			{ folderId: null, after: { kind: 'folder', id: 'c' } }
		);
		await vi.waitFor(() =>
			expect(document.querySelector('[role=status]')!.textContent).toBe('two, 4 of 4')
		);
		expect(document.activeElement).toBe(row('i:two'));
	});

	it('does not say what was refused, nor asks where it cannot go', async () => {
		const onplace = vi.fn(async () => false);
		show(FolderSidebar, mixedBase({ onplace, currentItemId: 'one' }));
		await press('ArrowUp', { altKey: true });
		expect(onplace).not.toHaveBeenCalled();
		await press('ArrowDown', { altKey: true });
		await tick();
		expect(onplace).toHaveBeenCalledOnce();
		expect(document.querySelector('[role=status]')!.textContent).toBe('');
	});

	it('without the right nothing is asked', async () => {
		const onplace = vi.fn();
		show(FolderSidebar, mixedBase({ onplace, canDrag: () => false, currentItemId: 'two' }));
		await press('ArrowUp', { altKey: true });
		expect(onplace).not.toHaveBeenCalled();
	});
});

describe('FolderPickerDialog', () => {
	const words = { root: 'All', move: 'Move', cancel: 'Cancel', close: 'Close' };
	const picker = (more = {}) => {
		const onpick = vi.fn();
		show(FolderPickerDialog, {
			...{ title: 'Move to', folders: base().folders, current: 'a', labels: words, onpick },
			...more
		});
		document.querySelector('dialog')!.open = true;
		return onpick;
	};
	const radios = () => [...document.querySelectorAll<HTMLInputElement>('input[type=radio]')];
	const move = () =>
		[...document.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Move')!;

	it('starts at the current folder, and only another one can be sent', () => {
		const onpick = picker();
		expect(radios().map((r) => r.value)).toEqual(['', 'a', 'b', 'c']);
		expect(radios()[1].checked).toBe(true);
		expect(move().disabled).toBe(true);
		radios()[0].click();
		flushSync();
		expect(move().disabled).toBe(false);
		document.querySelector('form')!.requestSubmit();
		expect(onpick).toHaveBeenCalledExactlyOnceWith(null);
	});

	it('keeps a folder that cannot be chosen in the list, and shows an error', () => {
		picker({ disabled: (id: string | null) => id === 'b', error: 'No right' });
		expect(radios().map((r) => r.disabled)).toEqual([false, false, true, false]);
		expect(document.querySelector('[role=alert]')!.textContent).toBe('No right');
	});
});
