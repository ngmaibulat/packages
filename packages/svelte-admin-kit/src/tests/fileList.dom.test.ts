import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import FileList from '../lib/controls/FileList.svelte';
import { fileKind, splitFileName, type FileListItem } from '../lib/controls/fileList';

describe('splitFileName', () => {
	it.each([
		['short.pdf', 'short.pdf', ''],
		['quarterly-report-2026-final.pdf', 'quarterly-report-2026', '-final.pdf'],
		['.a-very-long-name-that-starts-with-a-dot', '.a-very-long-name-that-starts-with', '-a-dot'],
		['a-name-without-any-ending-at-all', 'a-name-without-any-ending-', 'at-all'],
		['отчёт-за-четвёртый-квартал.xlsx', 'отчёт-за-четвёртый-к', 'вартал.xlsx'],
		['', '', '']
	])('%s', (name, head, tail) => {
		expect(splitFileName(name)).toEqual({ head, tail });
		expect(head + tail).toBe(name);
	});
	it('cuts no emoji in two', () => {
		const { head, tail } = splitFileName('😀'.repeat(30));
		expect(Array.from(tail)).toHaveLength(6);
		expect(head + tail).toBe('😀'.repeat(30));
	});
});

it.each([
	['a.PNG', 'picture'],
	['a.tar.gz', 'archive'],
	['a.csv', 'table'],
	['a.docx', 'text'],
	['png', 'other'],
	['', 'other']
])('the kind of %s is %s', (name, kind) => {
	expect(fileKind(name)).toBe(kind);
});

let app: Record<string, unknown> | undefined;
const settle = async () => {
	flushSync();
	await tick();
	flushSync();
};
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const spoken = () => $('[role=status]:not(.sak-spin)')!.textContent;

const file = (key: string, more: Partial<FileListItem> = {}): FileListItem => ({
	key,
	name: `${key}.pdf`,
	state: 'done',
	...more
});

/** Mounts it with a list that the test can replace. */
async function show(first: FileListItem[], props: Record<string, unknown> = {}) {
	const { fileListHost } = await import('./fileListHost.svelte');
	const host = fileListHost({
		items: first,
		label: 'Files',
		stateLabels: { waiting: 'Waiting', uploading: 'Uploading', done: 'ready', failed: 'Failed' },
		removeLabel: (name: string) => `Remove ${name}`,
		retryLabel: 'Try again',
		...props
	});
	app = mount(FileList, { target: document.body, props: host.props as never });
	await settle();
	return async (items: FileListItem[]) => {
		host.props.items = items;
		await settle();
	};
}

beforeEach(() => {
	document.body.innerHTML = '';
});
afterEach(async () => {
	if (app) await unmount(app);
	app = undefined;
});

describe('FileList', () => {
	it('shows name, size, state and progress of each file', async () => {
		await show([
			file('a', { size: 2048 }),
			file('b', { state: 'uploading', percent: 41.6 }),
			file('c', { state: 'uploading' }),
			file('d', { state: 'failed', error: 'Too large' }),
			file('e', { state: 'waiting' })
		]);
		const lines = [...document.querySelectorAll('li')].map((l) =>
			l.textContent!.replace(/\s+/g, ' ').trim()
		);
		expect(lines).toEqual([
			'a.pdf 2.0 KB',
			'b.pdf Uploading 42%',
			'c.pdf Uploading',
			expect.stringContaining('Failed: Too large'),
			'e.pdf Waiting'
		]);
		const bars = [...document.querySelectorAll('[role=progressbar]')];
		expect(bars.map((b) => b.getAttribute('aria-valuenow'))).toEqual(['42', null]);
	});

	it('has buttons only for what the caller can do', async () => {
		await show([file('a'), file('b', { state: 'failed' })]);
		expect(document.querySelectorAll('button')).toHaveLength(0);
	});

	it('tries only the failed file again', async () => {
		const onretry = vi.fn();
		await show([file('a'), file('b', { state: 'failed' })], { onretry });
		const buttons = document.querySelectorAll('button');
		expect([...buttons].map((b) => b.getAttribute('aria-label'))).toEqual(['Try again: b.pdf']);
		buttons[0].click();
		expect(onretry.mock.calls[0][0].key).toBe('b');
	});

	it('says "ready" and "failed", but no percent and nothing at the start', async () => {
		const set = await show([file('old'), file('a', { state: 'uploading', percent: 1 })]);
		expect(spoken()).toBe('');
		await set([file('old'), file('a', { state: 'uploading', percent: 60 })]);
		expect(spoken()).toBe('');
		await set([file('old'), file('a')]);
		expect(spoken()).toBe('a.pdf: ready');
		await set([file('old'), file('a'), file('b', { state: 'failed', error: 'Too large' })]);
		expect(spoken()).toBe('b.pdf: Failed. Too large');
	});

	it('moves the focus to the next file, then the one before, then above', async () => {
		const removed: string[] = [];
		const onemptied = vi.fn();
		const set = await show([file('a'), file('b'), file('c')], {
			onremove: (f: FileListItem) => removed.push(f.key),
			onemptied
		});
		const press = async (key: string, rest: string[]) => {
			const b = $<HTMLButtonElement>(`[aria-label="Remove ${key}.pdf"]`)!;
			b.focus();
			b.click();
			await settle();
			await set(rest.map((k) => file(k)));
			return document.activeElement!.getAttribute('aria-label');
		};
		expect(await press('b', ['a', 'c'])).toBe('Remove c.pdf');
		expect(await press('c', ['a'])).toBe('Remove a.pdf');
		expect(onemptied).not.toHaveBeenCalled();
		await press('a', []);
		expect(onemptied).toHaveBeenCalledOnce();
		expect(removed).toEqual(['b', 'c', 'a']);
	});

	it('leaves the focus alone when the caller keeps the file, or the person moved on', async () => {
		const set = await show([file('a'), file('b')], { onremove: () => {} });
		const first = $<HTMLButtonElement>('[aria-label="Remove a.pdf"]')!;
		first.focus();
		first.click();
		await settle();
		expect(document.activeElement).toBe(first);
		const other = document.body.appendChild(document.createElement('input'));
		other.focus();
		await set([file('b')]);
		expect(document.activeElement).toBe(other);
	});

	it('opens a finished file; a press with Ctrl stays with the browser', async () => {
		const onopen = vi.fn();
		await show([file('a', { href: '/a' }), file('b', { href: '/b', state: 'uploading' })], {
			onopen
		});
		const links = document.querySelectorAll('a');
		expect(links).toHaveLength(1);
		const press = (init: MouseEventInit) => {
			const e = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
			// jsdom cannot open a page; that is not what is asked here.
			links[0].addEventListener('click', () => {}, { once: true });
			links[0].dispatchEvent(e);
			return e.defaultPrevented;
		};
		expect(press({})).toBe(true);
		expect(onopen).toHaveBeenCalledOnce();
		expect(press({ ctrlKey: true })).toBe(false);
		expect(onopen).toHaveBeenCalledOnce();
	});

	it('gives the reason instead of removing', async () => {
		const onremove = vi.fn();
		await show([file('a')], { onremove, disabledReason: 'No connection' });
		$<HTMLButtonElement>('[aria-label="Remove a.pdf"]')!.click();
		expect(onremove).not.toHaveBeenCalled();
	});
});
