import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { dragItem, type DragItemOptions } from '../lib/drag';
import Toast from '../lib/feedback/Toast.svelte';

type Init = PointerEventInit & { pointerType?: string };
const fire = (el: EventTarget, type: string, x = 0, y = 0, init: Init = {}) =>
	el.dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			cancelable: true,
			composed: true,
			button: 0,
			buttons: type === 'pointerup' ? 0 : 1,
			isPrimary: true,
			pointerId: 1,
			pointerType: 'mouse',
			clientX: x,
			clientY: y,
			...init
		})
	);
const escape = () => {
	const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
	document.body.dispatchEvent(e);
	return e;
};
const picture = () => document.querySelector<HTMLElement>('.sak-drag-picture');

let card: HTMLElement;
let detach: (() => void) | undefined;
let calls: string[];

function attach(more: Partial<DragItemOptions<string>> = {}) {
	detach = dragItem<string>(() => ({
		targetAt: (x) => (x >= 100 ? 'right' : x >= 50 ? 'middle' : null),
		onstart: () => calls.push('start'),
		onover: (t) => calls.push(`over ${t}`),
		ondrop: (t, m) => calls.push(`drop ${t} ${m.dx},${m.dy}`),
		oncancel: () => calls.push('cancel'),
		...more
	}))(card);
}

beforeEach(() => {
	calls = [];
	document.body.innerHTML =
		'<div id="area"><div id="card"><a href="#x" id="link">Name</a><select><option>1</option><option selected>2</option></select></div></div>';
	card = document.getElementById('card')!;
});
afterEach(() => {
	detach?.();
	detach = undefined;
	// Whatever a test left waiting for the end of its press.
	fire(window, 'pointerdown');
	vi.useRealTimers();
});

describe('dragItem', () => {
	it('leaves a press of 3 px as a click', () => {
		attach();
		const click = vi.fn();
		card.addEventListener('click', click);
		fire(card, 'pointerdown', 10, 10);
		fire(window, 'pointermove', 13, 10);
		fire(window, 'pointerup', 13, 10);
		card.click();
		expect(calls).toEqual([]);
		expect(click).toHaveBeenCalledOnce();
	});

	it('gives each target once and drops on the last one', () => {
		attach();
		fire(card, 'pointerdown', 10, 10);
		fire(window, 'pointermove', 15, 10);
		expect(document.documentElement.classList.contains('sak-dragging')).toBe(true);
		fire(window, 'pointermove', 60, 10);
		fire(window, 'pointermove', 70, 10);
		fire(window, 'pointermove', 120, 14);
		fire(window, 'pointerup', 120, 14);
		expect(calls).toEqual(['start', 'over middle', 'over right', 'drop right 110,4']);
		expect(picture()).toBeNull();
		expect(document.documentElement.classList.contains('sak-dragging')).toBe(false);
	});

	it('shows a card of a zoomed area with its whole content zoomed, not only its box', () => {
		attach();
		Object.defineProperty(card, 'offsetWidth', { value: 200 });
		card.getBoundingClientRect = () => new DOMRect(30, 40, 100, 50);
		fire(card, 'pointerdown', 40, 50);
		fire(window, 'pointermove', 60, 55);
		const { left, width, height, transform, transformOrigin } = picture()!.style;
		expect([left, width, height]).toEqual(['30px', '200px', '100px']);
		expect(transform).toBe('translate(20px, 5px) scale(0.5)');
		expect(transformOrigin).toContain('0');
		fire(window, 'pointerup', 60, 55);
	});

	it('released on no target is a cancel; without targetAt it is a drop', () => {
		attach();
		fire(card, 'pointerdown', 10, 10);
		fire(window, 'pointermove', 20, 10);
		fire(window, 'pointerup', 20, 10);
		expect(calls).toEqual(['start', 'cancel']);
		detach?.();
		calls = [];
		attach({ targetAt: undefined });
		fire(card, 'pointerdown', 10, 10);
		fire(window, 'pointermove', 20, 10);
		fire(window, 'pointerup', 20, 10);
		expect(calls).toEqual(['start', 'drop null 10,0']);
	});

	it('Escape cancels, goes no further, and the late click is swallowed', () => {
		attach();
		const outer = vi.fn();
		const click = vi.fn();
		document.addEventListener('keydown', outer);
		card.addEventListener('click', click);
		fire(card, 'pointerdown', 10, 10);
		fire(window, 'pointermove', 60, 10);
		expect(escape().defaultPrevented).toBe(true);
		expect(outer).not.toHaveBeenCalled();
		fire(window, 'pointermove', 120, 10);
		fire(window, 'pointerup', 120, 10);
		card.click();
		expect(calls).toEqual(['start', 'over middle', 'cancel']);
		expect(click).not.toHaveBeenCalled();
		escape();
		expect(outer).toHaveBeenCalledOnce();
		document.removeEventListener('keydown', outer);
	});

	it('swallows the click after a drop, and only that one', () => {
		vi.useFakeTimers();
		attach();
		const click = vi.fn();
		card.addEventListener('click', click);
		fire(card, 'pointerdown', 10, 10);
		fire(window, 'pointermove', 60, 10);
		fire(window, 'pointerup', 60, 10);
		card.click();
		expect(click).not.toHaveBeenCalled();
		card.click();
		expect(click).toHaveBeenCalledOnce();
	});

	it.each([
		['a lost pointer', () => fire(window, 'pointercancel')],
		['a window without the focus', () => window.dispatchEvent(new Event('blur'))],
		['a release that nobody saw', () => fire(window, 'pointermove', 70, 10, { buttons: 0 })],
		['an element that went away', () => (card.remove(), fire(window, 'pointermove', 70, 10))],
		['a component that was destroyed', () => detach?.()]
	])('%s cancels', (_, act) => {
		attach();
		fire(card, 'pointerdown', 10, 10);
		fire(window, 'pointermove', 60, 10);
		act();
		fire(window, 'pointerup', 120, 10);
		expect(calls).toEqual(['start', 'over middle', 'cancel']);
		expect(picture()).toBeNull();
	});

	it('does not start from a field, another button, a finger, or when disabled', () => {
		attach();
		const pull = (el: Element, init: Init = {}) => {
			fire(el, 'pointerdown', 10, 10, init);
			fire(window, 'pointermove', 60, 10, init);
			fire(window, 'pointerup', 60, 10, init);
		};
		pull(card.querySelector('select')!);
		pull(card, { button: 2 });
		pull(card, { pointerType: 'touch' });
		detach?.();
		attach({ disabled: true });
		pull(card);
		expect(calls).toEqual([]);
		detach?.();
		attach({ touch: true });
		pull(card, { pointerType: 'touch' });
		expect(calls).toContain('drop middle 50,0');
	});

	it('starts from a link and stops the browser from dragging it', () => {
		attach();
		const link = document.getElementById('link')!;
		const own = new Event('dragstart', { bubbles: true, cancelable: true });
		link.dispatchEvent(own);
		expect(own.defaultPrevented).toBe(true);
		fire(link, 'pointerdown', 10, 10);
		fire(window, 'pointermove', 60, 10);
		expect(calls).toEqual(['start', 'over middle']);
	});

	it('gives the press to the inner of two', () => {
		attach();
		const inner = vi.fn();
		const link = document.getElementById('link')!;
		const off = dragItem(() => ({ ondrop: inner }))(link);
		fire(link, 'pointerdown', 10, 10);
		fire(window, 'pointermove', 60, 10);
		fire(window, 'pointerup', 60, 10);
		expect(inner).toHaveBeenCalledOnce();
		expect(calls).toEqual([]);
		off();
	});

	it('shows a copy without ids that keeps the chosen option', () => {
		attach();
		fire(card, 'pointerdown', 10, 10);
		fire(window, 'pointermove', 30, 15);
		const copy = picture()!;
		expect(copy.id).toBe('');
		expect(copy.querySelector('[id]')).toBeNull();
		expect(copy.getAttribute('aria-hidden')).toBe('true');
		expect(copy.querySelector('select')!.value).toBe('2');
		expect(copy.style.transform).toBe('translate(20px, 5px)');
		escape();
		detach?.();
		attach({ picture: false });
		fire(card, 'pointerdown', 10, 10);
		fire(window, 'pointermove', 30, 15);
		expect(picture()).toBeNull();
	});

	it('scrolls the nearest area at its edge and asks for the target again', async () => {
		const area = document.getElementById('area')!;
		area.style.overflowX = 'auto';
		Object.defineProperties(area, {
			scrollWidth: { value: 2000 },
			clientWidth: { value: 300 }
		});
		area.getBoundingClientRect = () => new DOMRect(0, 0, 300, 100);
		const targetAt = vi.fn(() => 'lane');
		let dx = 0;
		attach({ targetAt, onmove: (m) => (dx = m.dx) });
		fire(card, 'pointerdown', 100, 50);
		fire(window, 'pointermove', 295, 50);
		await vi.waitFor(() => expect(area.scrollLeft).toBeGreaterThan(20));
		const asked = targetAt.mock.calls.length;
		area.dispatchEvent(new Event('scroll'));
		expect(targetAt.mock.calls.length).toBe(asked + 1);
		expect(dx).toBe(195 + area.scrollLeft);
		escape();
		const at = area.scrollLeft;
		await new Promise((r) => setTimeout(r, 60));
		expect(area.scrollLeft).toBe(at);
	});
});

describe('Toast with two actions', () => {
	it('runs the second one and closes with the reason `action`', async () => {
		const onsecondary = vi.fn();
		const onclose = vi.fn();
		const toast = mount(Toast, {
			target: document.body,
			props: {
				open: true,
				message: 'Moved',
				actionLabel: 'Undo',
				onaction: vi.fn(),
				secondaryLabel: 'Open',
				onsecondary,
				onclose
			}
		});
		flushSync();
		const buttons = [...document.querySelectorAll<HTMLElement>('.sak-toast-action')];
		expect(buttons.map((b) => b.textContent)).toEqual(['Undo', 'Open']);
		buttons[1].click();
		expect(onsecondary).toHaveBeenCalledOnce();
		expect(onclose).toHaveBeenCalledWith('action');
		await unmount(toast);
	});

	it('shows no second button without its callback', () => {
		const toast = mount(Toast, {
			target: document.body,
			props: {
				open: true,
				message: 'x',
				actionLabel: 'Undo',
				onaction: vi.fn(),
				secondaryLabel: 'Open'
			}
		});
		flushSync();
		expect(document.querySelectorAll('.sak-toast-action')).toHaveLength(1);
		expect(document.querySelector('.sak-toast-two')).toBeNull();
		return unmount(toast);
	});
});
