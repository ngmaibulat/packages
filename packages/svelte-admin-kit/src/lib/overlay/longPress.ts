import type { Attachment } from 'svelte/attachments';

export type LongPressOptions = {
	/** Where the finger is, in viewport coordinates: the `x` and `y` of a ContextMenu. */
	onpress: (at: { x: number; y: number; target: Element }) => void;
	/** Milliseconds. */
	delay?: number;
	disabled?: boolean;
};

/** A finger never stands quite still. */
const SLACK = 8;

/**
 * A long press with a finger or a pen, for what a mouse does with the right button.
 * A mouse is ignored: it has `contextmenu`, which the caller handles too, because the keyboard
 * sends it as well. The options are a function, read at each press.
 */
export function longPress(options: () => LongPressOptions): Attachment<HTMLElement> {
	return (node) => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		let start: { id: number; x: number; y: number } | null = null;
		/** The press ran: the click that follows must not do something else. */
		let ran = false;

		function stop() {
			clearTimeout(timer);
			start = null;
		}
		function down(event: PointerEvent) {
			// The second finger of a pinch.
			if (start) return stop();
			ran = false;
			const { disabled, delay = 500 } = options();
			if (disabled || event.pointerType === 'mouse' || !event.isPrimary) return;
			const { clientX: x, clientY: y } = event;
			const target = event.target as Element;
			start = { id: event.pointerId, x, y };
			timer = setTimeout(() => {
				stop();
				ran = true;
				options().onpress({ x, y, target });
			}, delay);
		}
		function move(event: PointerEvent) {
			if (!start || event.pointerId !== start.id) return;
			if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > SLACK) stop();
		}
		function click(event: MouseEvent) {
			if (!ran) return;
			ran = false;
			event.preventDefault();
			event.stopPropagation();
		}
		// Android sends its own one in the middle of the press, and the menu would open twice.
		function menu(event: Event) {
			if (start || ran) event.preventDefault();
		}

		// In the capture phase: a canvas library inside may stop the event.
		const all: [string, (event: never) => void][] = [
			['pointerdown', down],
			['pointermove', move],
			['pointerup', stop],
			['pointercancel', stop],
			['click', click],
			['contextmenu', menu]
		];
		for (const [name, run] of all) node.addEventListener(name, run as EventListener, true);
		return () => {
			stop();
			for (const [name, run] of all) node.removeEventListener(name, run as EventListener, true);
		};
	};
}
