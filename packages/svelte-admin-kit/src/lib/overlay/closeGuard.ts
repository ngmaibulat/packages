/*
 * The question "may this window close?", shared by Dialog, Drawer and Sheet.
 *
 * Every way a PERSON closes the window comes through here: the ✕, Escape, the
 * "back" gesture and a press outside. `close()` and `open = false` do not: those
 * are the program's own decision, for example after saving.
 *
 * Escape needs two handlers. The browser turns it into a `cancel` event, but lets
 * the page stop only the first one: a second Escape without a click in between
 * closes the dialog whatever the page says. Stopping the KEY avoids that. `cancel`
 * still matters for the "back" gesture, which has no key.
 *
 * The key is watched on the document, because after a press on empty space inside
 * the dialog the focus is on <body>, and the event never passes the dialog.
 */

export type DialogCloseReason = 'close' | 'escape' | 'outside';

/** `false`, or a promise of it, keeps the window open. So does a promise that is rejected. */
export type BeforeClose<R extends DialogCloseReason = DialogCloseReason> = (
	reason: R
) => boolean | Promise<boolean>;

export type CloseGuard = {
	/** The person wants to close the window. */
	request: (reason: DialogCloseReason) => void;
	/** Handler for `cancel` of the <dialog>. */
	oncancel: (event: Event) => void;
	/** Call from `close` of the <dialog>: an answer that comes later is about a window that is gone. */
	closed: () => void;
	/** Watches Escape; returns its cleanup, so it can be the body of an `$effect`. */
	watch: () => (() => void) | undefined;
};

/** Is this dialog the one on top? Everything under a modal dialog is inert, so the point tells. */
function isOnTop(el: HTMLDialogElement): boolean {
	const at = document.elementFromPoint?.(window.innerWidth / 2, window.innerHeight / 2);
	return !at || at.closest('dialog[open]') === el;
}

export function closeGuard(
	dialog: () => HTMLDialogElement | null | undefined,
	options: () => {
		onbeforeclose?: BeforeClose;
		/** The caller's own handler, asked after `onbeforeclose` agreed. */
		oncancel?: (event: Event) => void;
	}
): CloseGuard {
	let asking = false;
	let opening = 0;

	function finish(el: HTMLDialogElement, reason: DialogCloseReason) {
		if (reason === 'escape') {
			const { oncancel } = options();
			if (oncancel) {
				const event = new Event('cancel', { cancelable: true });
				oncancel(event);
				if (event.defaultPrevented) return;
			}
		}
		if (el.open) el.close();
	}

	function request(reason: DialogCloseReason) {
		const el = dialog();
		if (!el?.open || asking) return;
		const { onbeforeclose } = options();
		if (!onbeforeclose) return finish(el, reason);

		let answer: boolean | Promise<boolean>;
		try {
			answer = onbeforeclose(reason);
		} catch (error) {
			// The text stays, and the fault is not hidden.
			reportError(error);
			return;
		}
		if (typeof answer === 'boolean') {
			if (answer) finish(el, reason);
			return;
		}
		asking = true;
		const mine = opening;
		answer
			.then(
				(yes) => yes,
				() => false
			)
			.then((yes) => {
				if (mine !== opening) return;
				asking = false;
				if (yes) finish(el, reason);
			});
	}

	return {
		request,
		oncancel(event) {
			// A file field inside sends a `cancel` of its own, and it bubbles.
			if (event.target !== event.currentTarget) return;
			const { onbeforeclose, oncancel } = options();
			if (!onbeforeclose) return oncancel?.(event);
			event.preventDefault();
			request('escape');
		},
		closed() {
			opening++;
			asking = false;
		},
		watch() {
			if (!options().onbeforeclose) return;
			const onkeydown = (event: KeyboardEvent) => {
				if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
				const el = dialog();
				if (!el?.open) return;
				const target = event.target as Element | null;
				const owner = target?.closest?.('dialog[open]');
				// Another window on top has its own Escape.
				if (owner ? owner !== el : !isOnTop(el)) return;
				event.preventDefault();
				request('escape');
			};
			document.addEventListener('keydown', onkeydown);
			return () => document.removeEventListener('keydown', onkeydown);
		}
	};
}
