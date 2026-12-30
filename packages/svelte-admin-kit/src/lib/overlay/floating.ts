import { placePanel, type AnchorRect, type PlacementSide } from './position';
import './floating.css';

/*
 * What every floating panel shares: top layer, position, and the ways it closes.
 * The panel is rendered only while open, so mounting is opening.
 *
 * The panel must stay a DOM descendant of the component that opened it. That is
 * what keeps it usable inside a modal <dialog> (which makes everything outside
 * itself inert) and what makes "pressed outside" a plain `contains`.
 *
 * Called from an `$effect` and returning its cleanup: actions are deprecated, and
 * attachments need Svelte 5.29. `getOptions` is read inside, so a change of anchor
 * runs the effect again and moves the panel.
 */

/** `removed`: the element the panel was tied to has left the page. */
export type CloseReason = 'escape' | 'outside' | 'moved' | 'removed';
export type Point = { x: number; y: number };
/**
 * What a panel is tied to: an element, a point, or a function that gives a rectangle, such as the
 * one of the selected text. The function is asked again whenever the page scrolls; `null` hides the
 * panel until there is something to point at again.
 */
export type Anchor = Element | Point | (() => AnchorRect | null);

export type FloatingOptions = {
	anchor: Anchor | undefined;
	placement?: PlacementSide;
	align?: 'start' | 'end';
	/** At least as wide as the anchor, and at least this many pixels. */
	minWidth?: number;
	/** Never taller than this, however much room there is. */
	maxHeight?: number;
	/** Close when the anchor moves (a menu) instead of following it. */
	closeOnMove?: boolean;
	/** Only the program closes it: Escape and a press outside belong to the page. */
	persistent?: boolean;
	onclose: (reason: CloseReason) => void;
};

type Panel = { node: HTMLElement; close: (reason: CloseReason) => void };

/** Open panels, the newest last: Escape belongs to that one alone. */
const open: Panel[] = [];

function onEscape(event: KeyboardEvent) {
	const top = open.at(-1);
	// While an input method is composing, Escape cancels the composition.
	if (!top || event.key !== 'Escape' || event.isComposing) return;
	// A dialog opened on top of the panel gets its own Escape.
	const dialog = document.activeElement?.closest('dialog[open]');
	if (dialog && !dialog.contains(top.node)) return;
	// preventDefault is what stops a surrounding modal <dialog> from closing too.
	event.preventDefault();
	event.stopPropagation();
	top.close('escape');
}

function isElement(anchor: FloatingOptions['anchor']): anchor is Element {
	return anchor instanceof Element;
}

function rectOf(anchor: Anchor): AnchorRect | null {
	if (typeof anchor === 'function') return anchor();
	if (isElement(anchor)) return anchor.getBoundingClientRect();
	return { top: anchor.y, bottom: anchor.y, left: anchor.x, right: anchor.x };
}

export function floating(node: HTMLElement, getOptions: () => FloatingOptions): () => void {
	function place() {
		const { anchor, placement, align, minWidth, maxHeight } = getOptions();
		if (!anchor) return;
		const rect = rectOf(anchor);
		node.style.visibility = rect ? '' : 'hidden';
		if (!rect) return;
		const root = document.documentElement;
		const viewport = {
			width: root.clientWidth || window.innerWidth,
			height: root.clientHeight || window.innerHeight
		};
		if (minWidth !== undefined) {
			node.style.minWidth = `${Math.min(Math.max(rect.right - rect.left, minWidth), viewport.width - 16)}px`;
		}

		// Measured at its natural height. Lifting the limit resets the scroll
		// position of whatever scrolls inside, so that is put back.
		const scrolled = [node, ...node.querySelectorAll('*')]
			.filter((el) => el.scrollTop > 0)
			.map((el) => [el, el.scrollTop] as const);
		// From the corner, where the width of the screen is all available to it.
		node.style.top = node.style.left = '0px';
		node.style.maxHeight = maxHeight === undefined ? 'none' : `${maxHeight}px`;
		const { width, height } = node.getBoundingClientRect();
		const at = placePanel(rect, { width, height }, viewport, {
			placement,
			align,
			rtl: getComputedStyle(node).direction === 'rtl'
		});
		node.style.top = `${at.top}px`;
		node.style.left = `${at.left}px`;
		node.style.maxHeight = `${Math.min(at.maxHeight, maxHeight ?? Infinity)}px`;
		for (const [el, top] of scrolled) el.scrollTop = top;
	}

	function onPointerDown(event: Event) {
		const target = event.target as Node;
		const { anchor, persistent, onclose } = getOptions();
		if (persistent || node.contains(target)) return;
		// The trigger closes the panel by its own click.
		if (isElement(anchor) && anchor.contains(target)) return;
		onclose('outside');
	}

	function onMove(event: Event) {
		const { anchor, closeOnMove, onclose } = getOptions();
		if (event.type === 'scroll' && event.target instanceof Node) {
			if (node.contains(event.target)) return;
			// Something else on the page scrolled; the anchor did not move.
			if (isElement(anchor) && !event.target.contains(anchor)) return;
		}
		if (closeOnMove) onclose('moved');
		else place();
	}

	// Inline, for a panel whose own style is something else until this runs.
	node.style.position = 'fixed';
	if (typeof node.showPopover === 'function') {
		node.setAttribute('popover', 'manual');
		if (!node.matches(':popover-open')) node.showPopover();
	}
	place();

	const { anchor: tiedTo, persistent } = getOptions();
	const removal =
		isElement(tiedTo) && tiedTo.isConnected
			? new MutationObserver(() => {
					if (tiedTo.isConnected) return;
					removal?.disconnect();
					getOptions().onclose('removed');
				})
			: null;
	removal?.observe(document, { childList: true, subtree: true });

	const panel: Panel = { node, close: (reason) => getOptions().onclose(reason) };
	if (!persistent) {
		if (open.length === 0) document.addEventListener('keydown', onEscape, true);
		open.push(panel);
	}
	document.addEventListener('pointerdown', onPointerDown, true);
	window.addEventListener('scroll', onMove, true);
	window.addEventListener('resize', onMove);
	// Content that grows or shrinks after opening: search results, a wrapped line.
	const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
	observer?.observe(node);

	return () => {
		const at = open.indexOf(panel);
		if (at >= 0) open.splice(at, 1);
		if (at >= 0 && open.length === 0) document.removeEventListener('keydown', onEscape, true);
		document.removeEventListener('pointerdown', onPointerDown, true);
		window.removeEventListener('scroll', onMove, true);
		window.removeEventListener('resize', onMove);
		observer?.disconnect();
		removal?.disconnect();
	};
}
