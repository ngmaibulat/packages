import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, tick, unmount, type Component } from 'svelte';
import CopyButton from '../lib/controls/CopyButton.svelte';
import { copyText } from '../lib/controls/copyText';
import FilterChips from '../lib/data/FilterChips.svelte';
import Pagination from '../lib/data/Pagination.svelte';
import Disclosure from '../lib/layout/Disclosure.svelte';

let mounted: Record<string, unknown>[] = [];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function show(component: Component<any, any, any>, props: Record<string, unknown>) {
	mounted.push(mount(component, { target: document.body, props }));
	flushSync();
}

async function settle() {
	await tick();
	flushSync();
	await tick();
}

afterEach(async () => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	await Promise.all(mounted.map((instance) => unmount(instance)));
	mounted = [];
	document.body.replaceChildren();
});

const buttons = () => [...document.querySelectorAll('button')];

describe('Pagination with buttons', () => {
	it('moves the focus on when the pressed button reaches the end', async () => {
		const props = $state({
			page: 2,
			pageSize: 10,
			total: 25,
			onpage: (n: number) => (props.page = n),
			label: 'Pages',
			rangeLabel: (from: number, to: number, total: number) => `${from}-${to}/${total}`,
			previousLabel: 'Back',
			nextLabel: 'Next'
		});
		show(Pagination, props);
		const [back, next] = buttons();
		next.focus();
		next.click();
		await settle();
		expect(document.querySelector('nav')?.textContent).toContain('21-25/25');
		expect(next.disabled).toBe(true);
		expect(document.activeElement).toBe(back);
		back.click();
		await settle();
		expect(document.activeElement).toBe(back);
		back.click();
		await settle();
		expect(back.disabled).toBe(true);
		expect(document.activeElement).toBe(next);
	});
});

describe('FilterChips', () => {
	function chipsWith(keys: string[]) {
		const props = $state({
			chips: keys.map((key) => ({ key, label: key.toUpperCase() })),
			onremove: (key: string) => {
				props.chips = props.chips.filter((c) => c.key !== key);
			},
			onreset: () => {
				props.chips = [];
			},
			removeLabel: (label: string) => `Remove ${label}`,
			resetLabel: 'Reset',
			emptyLabel: 'No filters',
			label: 'Filters'
		});
		show(FilterChips, props);
		return props;
	}
	const focused = () =>
		document.activeElement?.getAttribute('aria-label') ??
		document.activeElement?.textContent?.trim();
	async function press(index: number) {
		buttons()[index].focus();
		buttons()[index].click();
		await settle();
	}

	it('moves the focus to the next chip, then to reset, then to the row', async () => {
		chipsWith(['a', 'b', 'c']);
		await press(1);
		expect(focused()).toBe('Remove C');
		await press(1);
		expect(focused()).toBe('Reset');
		await press(0);
		expect(focused()).toBe('Filters');
		expect(document.body.textContent).toContain('No filters');
	});

	it('does not take the focus when the chips change for another reason', async () => {
		const props = chipsWith(['a', 'b']);
		props.chips = [];
		flushSync();
		await settle();
		expect(document.activeElement).toBe(document.body);
	});
});

describe('Disclosure', () => {
	it('calls `ontoggle` for the reader only', async () => {
		const ontoggle = vi.fn();
		const props = $state({
			title: 'History',
			open: true,
			ontoggle,
			children: createRawSnippet(() => ({ render: () => '<p>old</p>' }))
		});
		show(Disclosure, props);
		const details = document.querySelector('details')!;
		const event = () => details.dispatchEvent(new Event('toggle'));
		event();
		props.open = false;
		flushSync();
		event();
		expect(ontoggle).not.toHaveBeenCalled();
		details.open = true;
		event();
		flushSync();
		expect(ontoggle.mock.calls).toEqual([[true]]);
	});
});

describe('copyText', () => {
	const clipboard = { write: vi.fn(), writeText: vi.fn() };
	const execCommand = vi.fn();
	beforeEach(() => {
		clipboard.write.mockReset().mockResolvedValue(undefined);
		clipboard.writeText.mockReset().mockResolvedValue(undefined);
		execCommand.mockReset().mockReturnValue(true);
		(document as { execCommand?: unknown }).execCommand = execCommand;
	});
	afterEach(() => {
		delete (document as { execCommand?: unknown }).execCommand;
	});
	const stub = (value: unknown) =>
		vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: value }));

	it('copies HTML together with the text, and only text when HTML is refused', async () => {
		stub(clipboard);
		class Item {
			constructor(readonly parts: Record<string, Blob>) {}
		}
		vi.stubGlobal('ClipboardItem', Item);
		expect(await copyText('a', '<b>a</b>')).toBe(true);
		expect(Object.keys((clipboard.write.mock.calls[0][0] as Item[])[0].parts)).toEqual([
			'text/html',
			'text/plain'
		]);
		clipboard.write.mockRejectedValue(new Error('no'));
		expect(await copyText('a', '<b>a</b>')).toBe(true);
		expect(clipboard.writeText).toHaveBeenCalledWith('a');
	});

	it('without the clipboard API, selects the text inside the open dialog', async () => {
		stub(undefined);
		document.body.innerHTML = '<dialog open><button>x</button></dialog>';
		const button = buttons()[0];
		button.focus();
		let inside = false;
		execCommand.mockImplementation(() => {
			inside = document.querySelector('dialog textarea') !== null;
			return true;
		});
		expect(await copyText('a')).toBe(true);
		expect(inside).toBe(true);
		expect(document.querySelector('textarea')).toBeNull();
		expect(document.activeElement).toBe(button);
	});

	it('says when nothing worked', async () => {
		stub(undefined);
		execCommand.mockReturnValue(false);
		expect(await copyText('a')).toBe(false);
		execCommand.mockImplementation(() => {
			throw new Error('gone');
		});
		expect(await copyText('a')).toBe(false);
	});

	it('CopyButton tells the result for two seconds', async () => {
		vi.useFakeTimers();
		stub(clipboard);
		const text = vi.fn(() => 'built');
		show(CopyButton, {
			text,
			title: 'sum',
			label: 'Copy',
			copiedLabel: 'Copied',
			errorLabel: 'Failed'
		});
		const status = () => document.querySelector('[role=status]')?.textContent;
		expect(text).not.toHaveBeenCalled();
		expect(buttons()[0].title).toBe('sum');
		expect(status()).toBe('');
		buttons()[0].click();
		await vi.advanceTimersByTimeAsync(0);
		flushSync();
		expect(clipboard.writeText).toHaveBeenCalledWith('built');
		expect([status(), buttons()[0].textContent?.trim()]).toEqual(['Copied', 'Copied']);
		await vi.advanceTimersByTimeAsync(2000);
		flushSync();
		expect([status(), buttons()[0].textContent?.trim()]).toEqual(['', 'Copy']);

		clipboard.writeText.mockRejectedValue(new Error('no'));
		execCommand.mockReturnValue(false);
		buttons()[0].click();
		await vi.advanceTimersByTimeAsync(0);
		flushSync();
		expect(status()).toBe('Failed');
	});

	it('CopyButton with only an icon keeps its name', async () => {
		stub(clipboard);
		show(CopyButton, {
			text: 'a',
			shape: 'square',
			label: 'Copy',
			copiedLabel: 'Copied',
			errorLabel: 'Failed'
		});
		buttons()[0].click();
		await vi.waitFor(() => {
			flushSync();
			expect(buttons()[0].title).toBe('Copied');
		});
		expect(buttons()[0].getAttribute('aria-label')).toBe('Copy');
	});
});
