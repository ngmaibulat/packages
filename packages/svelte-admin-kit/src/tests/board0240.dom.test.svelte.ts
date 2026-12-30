import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, tick, unmount, type Component } from 'svelte';
import EntryList from '../lib/controls/EntryList.svelte';
import TilePalette from '../lib/controls/TilePalette.svelte';
import Toolbar from '../lib/controls/Toolbar.svelte';
import Countdown from '../lib/data/Countdown.svelte';
import PersonRow from '../lib/data/PersonRow.svelte';
import Gallery from '../lib/layout/Gallery.svelte';
import Sheet from '../lib/overlay/Sheet.svelte';
import { longPress } from '../lib/overlay/longPress';

let mounted: Record<string, unknown>[] = [];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function show(component: Component<any, any, any>, props: Record<string, unknown>) {
	mounted.push(mount(component, { target: document.body, props }));
	flushSync();
}

async function settle() {
	await tick();
	await tick();
	flushSync();
}

afterEach(async () => {
	vi.useRealTimers();
	await Promise.all(mounted.map((instance) => unmount(instance)));
	mounted = [];
	document.body.replaceChildren();
});

const icon = createRawSnippet(() => ({ render: () => '<i></i>' }));
const find = <T extends HTMLElement = HTMLElement>(css: string) =>
	document.querySelector<T>(css) as T;
const all = (css: string) => [...document.querySelectorAll<HTMLElement>(css)];
const press = (el: HTMLElement, key: string) =>
	el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
function type(el: HTMLInputElement | HTMLTextAreaElement, text: string) {
	el.value = text;
	el.dispatchEvent(new Event('input', { bubbles: true }));
	flushSync();
}

describe('Toolbar', () => {
	it('is one stop for Tab, moves by arrows and does not run a disabled tool', () => {
		const onselect = vi.fn();
		show(Toolbar, {
			label: 'Tools',
			icon,
			onselect,
			items: [
				{ key: 'a', label: 'A' },
				{ key: 'b', label: 'B', pressed: true },
				{
					key: 'c',
					label: 'C',
					disabled: true,
					badge: 2,
					badgeLabel: (n: number) => `${n} new`
				}
			]
		});
		const tools = all('button');
		expect(tools.map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
		tools[1].focus();
		press(tools[1], 'ArrowRight');
		flushSync();
		expect(document.activeElement).toBe(tools[2]);
		expect(tools.map((b) => b.tabIndex)).toEqual([-1, -1, 0]);
		expect(tools[2].getAttribute('aria-label')).toBe('C: 2 new');
		tools[2].click();
		expect(onselect).not.toHaveBeenCalled();
		tools[0].click();
		expect(onselect).toHaveBeenCalledWith('a', true);
	});
});

describe('TilePalette', () => {
	const props = () => ({
		groups: [
			{
				key: 'one',
				label: 'One',
				items: [
					{ key: 'x', label: 'Box' },
					{ key: 'y', label: 'Ring' }
				]
			},
			{ key: 'two', label: 'Two', items: [{ key: 'z', label: 'Star' }] }
		],
		tile: icon,
		onselect: vi.fn(),
		searchLabel: 'Find',
		emptyLabel: 'Nothing',
		folded: ['two']
	});

	it('opens a folded group for a search, and Enter takes the first one', () => {
		const p = props();
		show(TilePalette, p);
		expect(all('.sak-palette-tile')).toHaveLength(2);
		const field = find<HTMLInputElement>('input');
		press(field, 'Enter');
		expect(p.onselect).not.toHaveBeenCalled();
		type(field, 'star');
		expect(
			all('.sak-palette-tile').map((t) => t.ariaLabel ?? t.getAttribute('aria-label'))
		).toEqual(['Star']);
		press(field, 'Enter');
		expect(p.onselect).toHaveBeenCalledWith(expect.objectContaining({ key: 'z' }), true);
		type(field, 'zzz');
		expect(find('[role=status]').textContent).toBe('Nothing');
	});
});

describe('EntryList', () => {
	function entries(onadd: (text: string) => unknown) {
		const props = $state({
			entries: [
				{ id: '1', text: 'first' },
				{ id: '2', text: 'second' }
			],
			label: 'Notes',
			onadd,
			onchange: vi.fn(),
			onremove: (id: string) => (props.entries = props.entries.filter((e) => e.id !== id)),
			addLabel: 'New',
			editLabel: (t: string) => `Edit ${t}`,
			removeLabel: (t: string) => `Remove ${t}`,
			saveLabel: 'Save',
			cancelLabel: 'Cancel'
		});
		show(EntryList, props);
		return props;
	}

	it('empties the field after an add, and keeps the text that was refused', async () => {
		let accept = true;
		const onadd = vi.fn(async () => accept);
		entries(onadd);
		const field = find<HTMLInputElement>('input');
		type(field, '  hello ');
		press(field, 'Enter');
		await vi.waitFor(() => expect(field.value).toBe(''));
		expect(onadd).toHaveBeenCalledWith('hello');
		accept = false;
		type(field, 'again');
		press(field, 'Enter');
		await settle();
		expect(field.value).toBe('again');
	});

	it('saves by Enter, leaves by Escape, and never saves an empty text', async () => {
		const props = entries(vi.fn());
		for (const [key, text] of [
			['Escape', 'x'],
			['Enter', ' '],
			['Enter', 'changed']
		]) {
			find('[data-entry="1"]').click();
			flushSync();
			type(find<HTMLTextAreaElement>('textarea'), text);
			press(find('textarea'), key);
			await settle();
			expect(document.activeElement).toBe(find('[data-entry="1"]'));
		}
		expect(props.onchange.mock.calls).toEqual([['1', 'changed']]);
	});

	it('gives the focus to the next entry after a removal, and then to the field', async () => {
		entries(vi.fn());
		find('[aria-label="Remove first"]').click();
		await settle();
		expect(document.activeElement).toBe(find('[data-entry="2"]'));
		find('[aria-label="Remove second"]').click();
		await settle();
		expect(document.activeElement).toBe(find('input'));
	});
});

describe('Gallery', () => {
	it('filters by category and words, and keeps the choice', () => {
		const props = $state({
			items: [
				{ key: 'a', title: 'Plan', category: 'p' },
				{ key: 'b', title: 'Zones', category: 's', description: 'network' }
			],
			categories: [
				{ key: 'p', label: 'Planning' },
				{ key: 's', label: 'Schemes' },
				{ key: 'e', label: 'Empty' }
			],
			value: 'a' as string | null,
			picture: icon,
			allLabel: 'All',
			categoriesLabel: 'Categories',
			listLabel: 'Templates',
			searchLabel: 'Find',
			emptyLabel: 'Nothing'
		});
		show(Gallery, props);
		expect(all('.sak-gallery-tabs button')).toHaveLength(3);
		type(find<HTMLInputElement>('input[type=search]'), 'network');
		expect(all('.sak-gallery-title').map((t) => t.textContent)).toEqual(['Zones']);
		expect(props.value).toBe('a');
		all('.sak-gallery-tabs button')[1].click();
		flushSync();
		expect(find('[role=status]').textContent).toBe('Nothing');
	});
});

describe('PersonRow', () => {
	it('says what the initials cannot, and names the people who do not fit', () => {
		show(PersonRow, {
			label: 'Here',
			max: 1,
			people: [
				{ id: '1', name: 'Anna Bell', title: 'Anna Bell, hand raised', mark: '1' },
				{ id: '2', name: 'Carl' },
				{ id: '3', name: 'Dora' }
			]
		});
		const [first, more] = all('li');
		expect(first.title).toBe('Anna Bell, hand raised');
		expect(more.textContent).toContain('+2');
		expect(more.title).toBe('Carl, Dora');
	});
});

describe('Countdown', () => {
	it('follows the clock, uses the offset and ends once', () => {
		vi.useFakeTimers({ now: 1_000_000 });
		const onend = vi.fn();
		show(Countdown, { until: 1_013_000, offset: 10_000, label: 'Left', onend });
		const el = find('[role=timer]');
		expect(el.textContent?.trim()).toBe('0:03');
		vi.advanceTimersByTime(1000);
		flushSync();
		expect(el.textContent?.trim()).toBe('0:02');
		vi.advanceTimersByTime(10_000);
		flushSync();
		expect(el.textContent?.trim()).toBe('0:00');
		expect(onend).toHaveBeenCalledTimes(1);
	});
});

describe('Sheet', () => {
	it('opens as a modal with a name and reports the close', () => {
		// jsdom has no showModal.
		const proto = HTMLDialogElement.prototype;
		proto.showModal = function () {
			this.open = true;
		};
		proto.close = function () {
			this.open = false;
			this.dispatchEvent(new Event('close'));
		};
		const onclose = vi.fn();
		show(Sheet, { open: true, title: 'New note', closeLabel: 'Close', onclose, children: icon });
		const sheet = find<HTMLDialogElement>('dialog');
		expect(sheet.open).toBe(true);
		expect(document.getElementById(sheet.getAttribute('aria-labelledby')!)?.textContent).toBe(
			'New note'
		);
		find('[aria-label=Close]').click();
		expect(onclose).toHaveBeenCalledTimes(1);
	});
});

describe('longPress', () => {
	function box(onpress: () => void) {
		vi.useFakeTimers();
		const el = document.body.appendChild(document.createElement('div'));
		const off = longPress(() => ({ onpress }))(el);
		const send = (name: string, init: Record<string, unknown> = {}) => {
			const event = new MouseEvent(name, {
				bubbles: true,
				cancelable: true,
				clientX: 5,
				clientY: 5,
				...init
			});
			Object.defineProperties(event, {
				pointerType: { value: init.pointerType ?? 'touch' },
				pointerId: { value: init.pointerId ?? 1 },
				isPrimary: { value: init.isPrimary ?? true }
			});
			el.dispatchEvent(event);
			return event;
		};
		return { send, off };
	}

	it('runs after the delay and swallows the click after it', () => {
		const onpress = vi.fn();
		const { send, off } = box(onpress);
		send('pointerdown');
		vi.advanceTimersByTime(500);
		expect(onpress).toHaveBeenCalledWith(expect.objectContaining({ x: 5, y: 5 }));
		send('pointerup');
		expect(send('click').defaultPrevented).toBe(true);
		expect(send('click').defaultPrevented).toBe(false);
		if (off) off();
	});

	it('does not run for a move, a second finger, a mouse or a short press', () => {
		const onpress = vi.fn();
		const { send } = box(onpress);
		send('pointerdown');
		send('pointermove', { clientX: 30 });
		vi.advanceTimersByTime(600);
		send('pointerdown');
		send('pointerdown', { pointerId: 2, isPrimary: false });
		vi.advanceTimersByTime(600);
		send('pointerdown', { pointerType: 'mouse' });
		vi.advanceTimersByTime(600);
		send('pointerdown');
		send('pointerup');
		vi.advanceTimersByTime(600);
		expect(onpress).not.toHaveBeenCalled();
	});
});
