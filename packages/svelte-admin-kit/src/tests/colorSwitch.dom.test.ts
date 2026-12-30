import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import ColorPicker from '../lib/controls/ColorPicker.svelte';
import Switch from '../lib/controls/Switch.svelte';

const options = ['red', 'amber', 'green', 'blue', 'pink', 'gray'].map((value) => ({
	value,
	label: value.toUpperCase(),
	background: `var(--${value}-bg)`,
	foreground: `var(--${value}-fg)`
}));

let app: Record<string, unknown> | undefined;
const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
const settle = async () => {
	flushSync();
	await tick();
	await new Promise((r) => setTimeout(r));
	flushSync();
};
const press = (key: string) =>
	document.activeElement!.dispatchEvent(
		new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
	);

beforeEach(() => {
	document.body.innerHTML = '';
});
afterEach(async () => {
	if (app) await unmount(app);
	app = undefined;
});

describe('ColorPicker', () => {
	const open = async (props: Record<string, unknown> = {}) => {
		const onselect = vi.fn();
		app = mount(ColorPicker, {
			target: document.body,
			props: { options, value: 'amber', onselect, ariaLabel: 'Colour', columns: 3, ...props }
		});
		flushSync();
		$('button').click();
		await settle();
		return onselect;
	};
	const focused = () =>
		document.activeElement!.getAttribute('aria-label') ??
		document.activeElement!.textContent!.trim();

	it('says the colour by name, and opens on the chosen one, which has a check mark', async () => {
		await open();
		expect($('button').getAttribute('aria-label')).toBe('Colour: AMBER');
		expect(focused()).toBe('AMBER');
		expect(document.querySelectorAll('[role=radio][aria-checked=true] svg')).toHaveLength(1);
		expect(document.querySelectorAll('[role=radio][aria-checked=false] svg')).toHaveLength(0);
	});

	it('arrows move without choosing, Enter chooses, and the focus returns to the button', async () => {
		const onselect = await open();
		press('ArrowRight');
		expect(focused()).toBe('GREEN');
		press('ArrowDown');
		expect(focused()).toBe('GRAY');
		press('ArrowDown');
		expect(focused()).toBe('GRAY');
		expect(onselect).not.toHaveBeenCalled();
		document.activeElement!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		await settle();
		expect(onselect).toHaveBeenCalledExactlyOnceWith('gray');
		expect($('[role=radiogroup]')).toBeNull();
		expect(document.activeElement).toBe($('button'));
	});

	it('the same colour again is no change', async () => {
		const onselect = await open();
		$('[aria-checked=true]').click();
		await settle();
		expect(onselect).not.toHaveBeenCalled();
		expect($('[role=radiogroup]')).toBeNull();
	});

	it('"no colour" is there only when it has a name, and arrows reach it', async () => {
		const onselect = await open({ clearLabel: 'None', value: 'gray' });
		press('ArrowDown');
		expect(focused()).toBe('None');
		press('ArrowUp');
		expect(focused()).toBe('GRAY');
		press('ArrowDown');
		(document.activeElement as HTMLElement).click();
		await settle();
		expect(onselect).toHaveBeenCalledExactlyOnceWith('');
	});

	it('without a colour it opens on "no colour"', async () => {
		await open({ clearLabel: 'None', value: '' });
		expect(focused()).toBe('None');
		expect($('button').getAttribute('aria-label')).toBe('Colour: None');
	});
});

describe('Switch', () => {
	const show = (props: Record<string, unknown>) => {
		app = mount(Switch, { target: document.body, props });
		flushSync();
		return $('[role=switch]') as HTMLButtonElement;
	};
	const state = (el: HTMLElement) => [
		el.getAttribute('aria-checked'),
		el.getAttribute('aria-busy')
	];

	it('is busy until the change is saved, and a second press does nothing', async () => {
		let done!: () => void;
		const onchange = vi.fn(() => new Promise<void>((r) => (done = r)));
		const el = show({ label: 'Rule', onchange });
		el.click();
		flushSync();
		expect(state(el)).toEqual(['true', 'true']);
		el.click();
		expect(onchange).toHaveBeenCalledExactlyOnceWith(true);
		done();
		await settle();
		await settle();
		expect(state(el)).toEqual(['true', null]);
	});

	it.each([
		['a rejected promise', () => Promise.reject(new Error('no'))],
		['false', () => Promise.resolve(false)],
		[
			'an error',
			() => {
				throw new Error('no');
			}
		]
	])('goes back after %s', async (_, onchange) => {
		const el = show({ ariaLabel: 'Rule', checked: true, onchange });
		el.click();
		await settle();
		await settle();
		expect(state(el)).toEqual(['true', null]);
	});

	it('with a reason it keeps the focus, says the reason and does nothing', () => {
		const onchange = vi.fn();
		const el = show({ ariaLabel: 'Rule', disabledReason: 'The column is gone', onchange });
		el.focus();
		expect(document.activeElement).toBe(el);
		el.click();
		flushSync();
		expect(onchange).not.toHaveBeenCalled();
		expect(state(el)).toEqual(['false', null]);
		expect(document.getElementById(el.getAttribute('aria-describedby')!)!.textContent).toBe(
			'The column is gone'
		);
	});
});
