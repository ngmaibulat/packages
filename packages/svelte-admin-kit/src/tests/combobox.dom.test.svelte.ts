import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, tick, unmount, type Component } from 'svelte';
import CheckboxDropdown from '../lib/controls/CheckboxDropdown.svelte';
import Combobox from '../lib/controls/Combobox.svelte';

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

async function key(name: string, more: KeyboardEventInit = {}) {
	const event = new KeyboardEvent('keydown', {
		key: name,
		bubbles: true,
		cancelable: true,
		...more
	});
	(document.activeElement ?? document.body).dispatchEvent(event);
	flushSync();
	await tick();
	flushSync();
	return event;
}

async function type(text: string) {
	const input = find<HTMLInputElement>('[role=combobox]');
	input.value = text;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	flushSync();
	await tick();
}

const trigger = () => find<HTMLButtonElement>('.sak-combo-trigger');
const panel = () => document.querySelector('.sak-combo-panel');
const options = () =>
	[...document.querySelectorAll('[role=option]')].map((el) => el.textContent?.trim());
const active = () => {
	const id = find('[role=combobox]').getAttribute('aria-activedescendant');
	return id ? document.getElementById(id)?.textContent?.trim() : undefined;
};
const status = () => find('[role=status]').textContent;

const items = [
	{ id: 'a', label: 'Ann' },
	{ id: 'b', label: 'Boris' },
	{ id: 'c', label: 'Carl' },
	{ id: 'd', label: 'Dora', disabled: true }
];
const texts = { label: 'Owner', searchLabel: 'Search', emptyLabel: 'No matches' };

describe('Combobox', () => {
	it('opens on the chosen row and moves with the keys', async () => {
		show(Combobox, { ...texts, items, value: 'b' });
		trigger().focus();
		await key('ArrowDown');
		expect(document.activeElement).toBe(find('[role=combobox]'));
		expect(active()).toBe('Boris');
		await key('ArrowDown');
		expect(active()).toBe('Carl');
		await key('Home', { ctrlKey: true });
		expect(active()).toBe('Ann');
		await key('PageDown');
		expect(active()).toBe('Dora');
		// A disabled row can be read, not chosen.
		await key('Enter');
		expect(panel()).not.toBeNull();
		expect((await key('Escape')).defaultPrevented).toBe(true);
		expect(panel()).toBeNull();
		expect(document.activeElement).toBe(trigger());
	});

	it('typing on the closed field opens it with that letter, on the first match', async () => {
		const onchange = vi.fn();
		show(Combobox, { ...texts, items, value: 'a', noneLabel: 'Nobody', onchange });
		trigger().focus();
		await key('r');
		expect(find<HTMLInputElement>('[role=combobox]').value).toBe('r');
		expect(options()).toEqual(['Nobody', 'Boris', 'Carl', 'Dora']);
		expect(active()).toBe('Boris');
		await key('Enter');
		await tick();
		expect(onchange.mock.calls).toEqual([['b', items[1]]]);
		expect(trigger().textContent?.trim()).toBe('Boris');
		expect(trigger().getAttribute('aria-label')).toBe('Owner: Boris');
	});

	it('Enter without a match neither clears the value nor submits the form', async () => {
		const form = document.createElement('form');
		document.body.append(form);
		const onchange = vi.fn();
		show(Combobox, { ...texts, items, value: 'a', noneLabel: 'Nobody', onchange }, form);
		trigger().click();
		await tick();
		await type('zzz');
		expect(status()).toBe('No matches');
		expect((await key('Enter')).defaultPrevented).toBe(true);
		expect(onchange).not.toHaveBeenCalled();
	});

	it('the form has the new value before `onchange` runs; "none" clears it', async () => {
		const form = document.createElement('form');
		document.body.append(form);
		const seen: unknown[] = [];
		const onchange = (id: string, item: unknown) =>
			seen.push([id, item, new FormData(form).get('owner')]);
		show(
			Combobox,
			{ ...texts, items, value: 'a', name: 'owner', noneLabel: 'Nobody', onchange },
			form
		);
		trigger().click();
		await tick();
		await key('Home', { ctrlKey: true });
		await key('Enter');
		await tick();
		expect(seen).toEqual([['', null, '']]);
		expect(trigger().textContent?.trim()).toBe('Nobody');
	});

	it('shows and keeps a value that is not among the items', async () => {
		const form = document.createElement('form');
		document.body.append(form);
		show(Combobox, { ...texts, items, value: 'x', selectedLabel: 'Gone', name: 'owner' }, form);
		expect(trigger().textContent?.trim()).toBe('Gone');
		trigger().click();
		await tick();
		expect(options()[0]).toBe('Gone');
		await key('Escape');
		expect(new FormData(form).get('owner')).toBe('x');
	});

	it('takes the focus back after the caller disabled it to save', async () => {
		const props = $state({
			...texts,
			items,
			value: 'a',
			disabled: false,
			onchange: () => {
				props.disabled = true;
				// jsdom keeps the focus on a disabled button; a browser does not.
				trigger().blur();
			}
		});
		show(Combobox, props);
		trigger().click();
		await tick();
		await key('ArrowDown');
		await key('Enter');
		await tick();
		expect(document.activeElement).toBe(document.body);
		props.disabled = false;
		flushSync();
		expect(document.activeElement).toBe(trigger());
	});

	it('Tab leaves from the button; Shift+Tab stays on it', async () => {
		show(Combobox, { ...texts, items });
		trigger().click();
		await tick();
		expect((await key('Tab')).defaultPrevented).toBe(false);
		expect(document.activeElement).toBe(trigger());
		trigger().click();
		await tick();
		expect((await key('Tab', { shiftKey: true })).defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(trigger());
		expect(panel()).toBeNull();
	});

	it('an empty required field stops the form, says why and takes the focus', async () => {
		const form = document.createElement('form');
		document.body.append(form);
		show(Combobox, { ...texts, items, required: true }, form);
		expect(form.checkValidity()).toBe(false);
		flushSync();
		expect(document.activeElement).toBe(trigger());
		expect(trigger().getAttribute('aria-invalid')).toBe('true');
		expect(find('[role=alert]')).toBeTruthy();
		trigger().click();
		await tick();
		await key('Enter');
		await tick();
		expect(form.checkValidity()).toBe(true);
		expect(document.querySelector('[role=alert]')).toBeNull();
	});
});

describe('Combobox with `search`', () => {
	const base = { ...texts, loadingLabel: 'Loading', errorLabel: 'Failed' };

	function manual() {
		const calls: {
			query: string;
			signal: AbortSignal;
			resolve: (found: unknown[]) => void;
			reject: (error: Error) => void;
		}[] = [];
		const search = (query: string, signal: AbortSignal) =>
			new Promise((resolve, reject) => calls.push({ query, signal, resolve, reject }));
		return { calls, search };
	}
	const settle = async () => {
		await vi.advanceTimersByTimeAsync(0);
		flushSync();
	};

	it('waits 200 ms, cancels the previous search and ignores its late answer', async () => {
		vi.useFakeTimers();
		const { calls, search } = manual();
		show(Combobox, { ...base, search });
		trigger().click();
		await settle();
		expect(status()).toBe('Loading');
		expect(calls.map((c) => c.query)).toEqual(['']);

		await type('b');
		await vi.advanceTimersByTimeAsync(150);
		await type('bo');
		expect(calls[0].signal.aborted).toBe(true);
		await vi.advanceTimersByTimeAsync(199);
		expect(calls).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(calls[1].query).toBe('bo');

		await type('bor');
		await vi.advanceTimersByTimeAsync(200);
		calls[2].resolve([items[1]]);
		await settle();
		calls[1].resolve([items[0]]);
		calls[0].reject(new Error('aborted'));
		await settle();
		expect(options()).toEqual(['Boris']);
		expect(status()).toBe('');

		await key('Enter');
		await settle();
		expect(trigger().textContent?.trim()).toBe('Boris');
	});

	it('Enter does not take a row of the previous answer while a new one is on its way', async () => {
		vi.useFakeTimers();
		const { calls, search } = manual();
		const onchange = vi.fn();
		show(Combobox, { ...base, search, onchange });
		trigger().click();
		await settle();
		calls[0].resolve(items);
		await settle();
		await type('c');
		await key('Enter');
		await settle();
		expect(onchange).not.toHaveBeenCalled();
		expect(panel()).not.toBeNull();
	});

	it('says that it failed, not that nothing matched', async () => {
		vi.useFakeTimers();
		const { calls, search } = manual();
		show(Combobox, { ...base, search });
		trigger().click();
		await settle();
		calls[0].reject(new Error('offline'));
		await settle();
		expect(status()).toBe('Failed');
	});

	it('aborts when it is removed', async () => {
		vi.useFakeTimers();
		const { calls, search } = manual();
		show(Combobox, { ...base, search });
		trigger().click();
		await settle();
		await unmount(mounted.pop()!);
		expect(calls[0].signal.aborted).toBe(true);
	});
});

describe('CheckboxDropdown', () => {
	it('names the button by label and selection, closes on Escape and outside', async () => {
		show(CheckboxDropdown, {
			label: 'State',
			summary: 'New, Open',
			children: createRawSnippet(() => ({ render: () => '<input id="box" type="checkbox" />' }))
		});
		const summary = find('summary');
		const name = summary
			.getAttribute('aria-labelledby')!
			.split(' ')
			.map((id) => document.getElementById(id)?.textContent?.trim());
		expect(name).toEqual(['State', 'New, Open']);

		const details = find<HTMLDetailsElement>('details');
		const open = async () => {
			details.open = true;
			details.dispatchEvent(new Event('toggle'));
			flushSync();
			await tick();
		};
		await open();
		find('#box').focus();
		await key('Escape');
		expect(details.open).toBe(false);
		expect(document.activeElement).toBe(summary);

		await open();
		find('#box').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		flushSync();
		expect(details.open).toBe(true);
		document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		flushSync();
		expect(details.open).toBe(false);
	});
});
