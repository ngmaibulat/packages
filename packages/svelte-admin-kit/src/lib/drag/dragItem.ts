import { edgeStep, isDrag, pictureZoom } from './dragLogic';
import './drag.css';

// Dragging something with the pointer, as an attachment:
//
//   {@attach dragItem(() => ({ targetAt, onover, ondrop, oncancel }))}
//
// Pointer events and not the browser's own drag and drop: that one says nothing
// about scrolling, and its Escape and its picture differ between browsers.
//
// THE OPTIONS ARE A FUNCTION, read when an event happens and never while the
// attachment is set up. Svelte runs an attachment again when a value it read
// changes, so with a plain object the first `onover` that marks a target would
// tear down the drag that called it.
//
// It has no keyboard way. Every caller must offer one ("Move to…" in a menu).

export type DragMove = {
	/** Where the pointer is, in the window. */
	x: number;
	y: number;
	/** How far it went from the press, with what was scrolled meanwhile. */
	dx: number;
	dy: number;
};

export type DragItemOptions<T> = {
	/** Nothing starts; a press and a click work as without the attachment. */
	disabled?: boolean;
	/** What is under the pointer, or nothing. Asked again when something scrolls. */
	targetAt?: (x: number, y: number) => T | null | undefined;
	onstart?: () => void;
	/** The target has changed; `null` = over none. Mark it here. */
	onover?: (target: T | null) => void;
	onmove?: (move: DragMove) => void;
	/** Released on a target. Without `targetAt`: released anywhere, with `null`. */
	ondrop: (target: T, move: DragMove) => void;
	/** Escape, a lost pointer, or released on no target. Change nothing. */
	oncancel?: () => void;
	/** Pixels before a press becomes a drag (4). 0 for an edge that is pulled. */
	threshold?: number;
	/**
	 * A finger drags too. Only for a small handle with `touch-action: none`:
	 * elsewhere a finger must scroll.
	 */
	touch?: boolean;
	/** Scroll at the edges, and count what was scrolled in `dx`/`dy` (true). */
	scroll?: boolean;
	/** Show a copy of the element beside the pointer (true). */
	picture?: boolean;
	/** The cursor during the drag ("grabbing"). */
	cursor?: string;
};

/** A press here belongs to the field. */
const FIELDS = 'input, select, textarea, [contenteditable]:not([contenteditable="false"])';

/** Presses that an inner element has taken. */
const taken = new WeakSet<Event>();

function ancestorsOf(el: Element): Element[] {
	const root = document.scrollingElement ?? document.documentElement;
	const out: Element[] = [];
	for (let p = el.parentElement; p && p !== document.body && p !== root; p = p.parentElement)
		out.push(p);
	return [...out, root];
}

function scrollsOn(el: Element, axis: 'x' | 'y'): boolean {
	const more = axis === 'x' ? el.scrollWidth > el.clientWidth : el.scrollHeight > el.clientHeight;
	if (!more || el === (document.scrollingElement ?? document.documentElement)) return more;
	const style = getComputedStyle(el);
	return /auto|scroll/.test(axis === 'x' ? style.overflowX : style.overflowY);
}

/** The part of a scrolling area that is on the screen. */
function visibleBox(el: Element) {
	const screen = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
	if (el === (document.scrollingElement ?? document.documentElement)) return screen;
	const box = el.getBoundingClientRect();
	return {
		left: Math.max(box.left, 0),
		top: Math.max(box.top, 0),
		right: Math.min(box.right, innerWidth),
		bottom: Math.min(box.bottom, innerHeight)
	};
}

function pictureOf(el: HTMLElement) {
	const box = el.getBoundingClientRect();
	// Inside a zoomed area the box is zoomed and the text is not: the copy stands outside that area.
	const zoom = pictureZoom(box.width, el.offsetWidth);
	const scale = zoom === 1 ? '' : ` scale(${zoom})`;
	const copy = el.cloneNode(true) as HTMLElement;
	// A second id, or a second radio of the same group, would act on the page.
	for (const node of [copy, ...copy.querySelectorAll('*')]) {
		node.removeAttribute('id');
		node.removeAttribute('name');
	}
	// A copy of a list shows its first choice.
	const lists = copy.querySelectorAll('select');
	el.querySelectorAll('select').forEach((s, i) => (lists[i].selectedIndex = s.selectedIndex));
	copy.setAttribute('aria-hidden', 'true');
	copy.setAttribute('inert', '');
	copy.classList.add('sak-drag-picture');
	Object.assign(copy.style, {
		left: `${box.left}px`,
		top: `${box.top}px`,
		width: `${box.width / zoom}px`,
		height: `${box.height / zoom}px`,
		...(scale && { transformOrigin: '0 0', transform: scale })
	});
	// Beside a modal dialog's content, or its backdrop would cover the picture.
	(el.closest('dialog[open]') ?? document.body).append(copy);
	return {
		move: (dx: number, dy: number) =>
			(copy.style.transform = `translate(${dx}px, ${dy}px)${scale}`),
		remove: () => copy.remove()
	};
}

/** The release after a drag is a click too, on whatever is under the pointer. */
function swallowClick(pointerId: number, released: boolean) {
	const abort = new AbortController();
	const opts = { signal: abort.signal, capture: true };
	const soon = () => setTimeout(() => abort.abort());
	addEventListener(
		'click',
		(e) => {
			e.preventDefault();
			e.stopImmediatePropagation();
			abort.abort();
		},
		opts
	);
	// A new press is a new click.
	addEventListener('pointerdown', () => abort.abort(), opts);
	if (released) soon();
	else {
		// Escape: the button is still down, and its click comes with the release.
		const up = (e: PointerEvent) => {
			if (e.pointerId === pointerId) soon();
		};
		addEventListener('pointerup', up, opts);
		addEventListener('pointercancel', up, opts);
	}
}

export function dragItem<T = null>(options: () => DragItemOptions<T>) {
	return (el: HTMLElement) => {
		let stop: (() => void) | null = null;

		function down(event: PointerEvent) {
			if (event.button !== 0 || !event.isPrimary || stop || taken.has(event)) return;
			const at = event.target instanceof Element ? event.target : null;
			if (at?.closest(FIELDS)) return;
			const first = options();
			if (first.disabled || (event.pointerType === 'touch' && !first.touch)) return;
			taken.add(event);

			const follow = first.scroll !== false;
			const areas = ancestorsOf(el);
			const before = areas.map((a) => [a.scrollLeft, a.scrollTop] as const);
			const abort = new AbortController();
			const opts = { signal: abort.signal, capture: true };
			let x = event.clientX;
			let y = event.clientY;
			let dragging = false;
			let target: T | null = null;
			let picture: ReturnType<typeof pictureOf> | null = null;
			let frame = 0;

			function moved(): DragMove {
				let dx = x - event.clientX;
				let dy = y - event.clientY;
				if (follow)
					areas.forEach((a, i) => {
						dx += a.scrollLeft - before[i][0];
						dy += a.scrollTop - before[i][1];
					});
				return { x, y, dx, dy };
			}

			function look() {
				if (!dragging) return;
				const o = options();
				if (o.targetAt) {
					const next = o.targetAt(x, y) ?? null;
					if (next !== target) {
						target = next;
						o.onover?.(next);
					}
				}
				o.onmove?.(moved());
			}

			function finish(how: 'drop' | 'cancel', released: boolean) {
				if (stop === null) return;
				stop = null;
				abort.abort();
				cancelAnimationFrame(frame);
				picture?.remove();
				if (!dragging) return;
				document.documentElement.classList.remove('sak-dragging');
				document.documentElement.style.removeProperty('--_sak-drag-cursor');
				swallowClick(event.pointerId, released);
				const o = options();
				if (how === 'drop' && (target !== null || !o.targetAt)) o.ondrop(target as T, moved());
				else o.oncancel?.();
			}
			const cancel = () => finish('cancel', false);

			function scrollAtEdges() {
				if (!el.isConnected) return cancel();
				const ax = areas.find((a) => scrollsOn(a, 'x'));
				const ay = areas.find((a) => scrollsOn(a, 'y'));
				if (ax) {
					const box = visibleBox(ax);
					const step = edgeStep(x, box.left, box.right);
					if (step) ax.scrollLeft += step;
				}
				if (ay) {
					const box = visibleBox(ay);
					const step = edgeStep(y, box.top, box.bottom);
					if (step) ay.scrollTop += step;
				}
				// The `scroll` event looks for the target again.
				frame = requestAnimationFrame(scrollAtEdges);
			}

			function begin() {
				const o = options();
				dragging = true;
				if (o.picture !== false) picture = pictureOf(el);
				document.documentElement.style.setProperty('--_sak-drag-cursor', o.cursor ?? 'grabbing');
				document.documentElement.classList.add('sak-dragging');
				o.onstart?.();
				if (follow) frame = requestAnimationFrame(scrollAtEdges);
			}

			stop = cancel;
			const mine = (e: PointerEvent) => e.pointerId === event.pointerId;
			addEventListener(
				'pointermove',
				(e) => {
					if (!mine(e)) return;
					// Released where nobody could tell us, or the element is gone.
					if (e.buttons === 0) return finish('cancel', true);
					if (!el.isConnected) return cancel();
					x = e.clientX;
					y = e.clientY;
					if (!dragging) {
						if (!isDrag(x - event.clientX, y - event.clientY, first.threshold)) return;
						begin();
						// `onstart` may have ended it.
						if (!stop) return;
					}
					picture?.move(x - event.clientX, y - event.clientY);
					look();
				},
				opts
			);
			addEventListener(
				'pointerup',
				(e) => {
					if (!mine(e)) return;
					if (dragging) {
						x = e.clientX;
						y = e.clientY;
						look();
					}
					finish(el.isConnected ? 'drop' : 'cancel', true);
				},
				opts
			);
			addEventListener('pointercancel', (e) => mine(e) && finish('cancel', true), opts);
			addEventListener('blur', (e) => e.target === e.currentTarget && cancel(), opts);
			addEventListener('scroll', () => follow && look(), opts);
			// The mouse only: a finger that rests on a handle asks for a menu too.
			addEventListener('contextmenu', () => event.pointerType === 'mouse' && cancel(), opts);
			addEventListener('selectstart', (e) => e.preventDefault(), opts);
			addEventListener(
				'keydown',
				(e) => {
					if (e.key !== 'Escape') return;
					if (dragging) {
						// Not also the drawer or dialog it is in.
						e.preventDefault();
						e.stopImmediatePropagation();
					}
					cancel();
				},
				opts
			);
		}

		/** A link or picture inside would start the browser's own drag. */
		const dragstart = (e: Event) => e.preventDefault();

		el.addEventListener('pointerdown', down);
		el.addEventListener('dragstart', dragstart);
		return () => {
			el.removeEventListener('pointerdown', down);
			el.removeEventListener('dragstart', dragstart);
			stop?.();
		};
	};
}
