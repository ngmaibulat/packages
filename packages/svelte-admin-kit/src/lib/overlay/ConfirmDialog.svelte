<script lang="ts">
	import type { Snippet } from 'svelte';
	import Button from '../controls/Button.svelte';
	import Alert from '../feedback/Alert.svelte';
	import Dialog from './Dialog.svelte';
	import DialogBody from './DialogBody.svelte';
	import DialogFooter from './DialogFooter.svelte';
	import './dialog.css';

	// "Are you sure?" — the shape every destructive action needs, with the two
	// states such an action actually has: in flight, and failed.
	//
	// Those two are why this is worth a component. A confirm dialog without a
	// busy state lets an impatient second click fire the request twice, and one
	// without an error slot has to close on failure and report the problem
	// somewhere the user is no longer looking. Both were hand-rolled per call
	// site before, and not always with both states.
	//
	// The confirm button is `loading` rather than merely `disabled` while busy:
	// Button's loading state already blocks the click and says why.
	//
	// TWO LAYOUTS. `dialog` is the ordinary modal: a title bar above the message.
	// `alert` drops the bar and puts a toned mark beside the question, so the one
	// decision on screen reads at a glance — the layout the app this came from
	// had built for itself beside this component, which left it with two confirm
	// dialogs that looked nothing alike.
	//
	// What both layouts share, and why:
	// - CANCEL TAKES THE INITIAL FOCUS. Enter on a freshly opened destructive
	//   dialog must never be the destructive answer.
	// - A BACKDROP CLICK CANCELS (`closeOnBackdrop`). It is the same answer as
	//   Cancel, and a confirm dialog has nothing in it to lose.
	// - WHILE BUSY NOTHING CLOSES IT — not Escape, not the backdrop, not ✕.
	//   Closing mid-request would hide the error the request may still produce.

	let {
		dialog = $bindable<HTMLDialogElement | undefined>(),
		open = $bindable<boolean | undefined>(undefined),
		title,
		body,
		confirmLabel,
		cancelLabel,
		closeLabel,
		busy = false,
		error = '',
		destructive = true,
		confirmVariant,
		size = 'md',
		layout = 'dialog',
		closeOnBackdrop = true,
		onConfirm,
		onclose,
		details,
		mark
	}: {
		dialog?: HTMLDialogElement;
		/** Two-way open state. See Dialog for why it defaults to `undefined`. */
		open?: boolean;
		title: string;
		body?: string;
		confirmLabel: string;
		cancelLabel: string;
		/** Accessible name for the ✕, which both layouts draw. */
		closeLabel: string;
		busy?: boolean;
		error?: string;
		/** Red confirm button. Off for a merely-consequential action. */
		destructive?: boolean;
		/**
		 * Overrides what `destructive` would pick, for the middle of the scale it
		 * cannot express.
		 *
		 * Not every consequential action is destructive. Switching which
		 * certificate an install serves destroys nothing and is trivially
		 * reversible, but it changes what every client sees on the next
		 * handshake — amber, where a blue "primary" understates it and a red
		 * "danger" tells the operator to expect loss that is not coming.
		 */
		confirmVariant?: 'primary' | 'warning' | 'danger';
		size?: 'sm' | 'md' | 'lg';
		/** `dialog`: title bar above the message. `alert`: a toned mark beside it. */
		layout?: 'dialog' | 'alert';
		/** A click on the backdrop cancels (never while `busy`). */
		closeOnBackdrop?: boolean;
		onConfirm: () => void;
		/** Fires however the dialog closed — Cancel, ✕, Escape or the backdrop. */
		onclose?: () => void;
		/** Extra content between the message and the buttons — a list, a checkbox. */
		details?: Snippet;
		/**
		 * The `alert` layout's mark. Defaults to a warning sign unless the confirm
		 * tone is `primary` (then a question mark); pass one to use the app's own
		 * icon set.
		 */
		mark?: Snippet;
	} = $props();

	const titleId = $props.id();
	const tone = $derived(confirmVariant ?? (destructive ? 'danger' : 'primary'));

	function cancel() {
		if (busy) return;
		if (open !== undefined) open = false;
		dialog?.close();
	}

	// Escape is a close the browser performs; refuse it while a request runs.
	function guardCancel(event: Event) {
		if (busy) event.preventDefault();
	}

	// A click whose target is the <dialog> element itself landed on the backdrop:
	// the surface fills the element edge to edge, so any click on content has a
	// descendant as its target. Attached here rather than through Dialog's props
	// because it must behave the same in both layouts. The press must have started
	// there as well: selecting text and letting go outside also ends in a click
	// on the <dialog>.
	$effect(() => {
		const el = dialog;
		if (!el || !closeOnBackdrop) return;
		let pressedBackdrop = false;
		const onPointerDown = (event: PointerEvent) => {
			pressedBackdrop = event.target === el;
		};
		const onClick = (event: MouseEvent) => {
			if (event.target === el && pressedBackdrop) cancel();
			pressedBackdrop = false;
		};
		el.addEventListener('pointerdown', onPointerDown);
		el.addEventListener('click', onClick);
		return () => {
			el.removeEventListener('pointerdown', onPointerDown);
			el.removeEventListener('click', onClick);
		};
	});

	// The `alert` layout renders its own <dialog>, so it repeats Dialog's
	// `open` sync — see Dialog for why `undefined` means "not driven this way".
	$effect(() => {
		if (layout !== 'alert' || open === undefined || !dialog) return;
		if (open && !dialog.open) dialog.showModal();
		else if (!open && dialog.open) dialog.close();
	});

	function handleAlertClose() {
		if (open !== undefined) open = false;
		onclose?.();
	}
</script>

{#snippet actions()}
	<Button variant="secondary" size="sm" disabled={busy} autofocus onclick={cancel}>
		{cancelLabel}
	</Button>
	<!--
	  SOLID, where a bare `danger` Button would be outlined.

	  That inversion is deliberate and it is about context, not emphasis. An
	  outlined delete is right in a table row because it sits among many and a
	  row of filled red buttons is a wall of alarm. Here it is the only thing
	  on the surface to press, and the outline reads as the secondary choice
	  next to a Cancel that actually is one.
	-->
	<Button variant={tone} appearance="solid" size="sm" loading={busy} onclick={onConfirm}>
		{confirmLabel}
	</Button>
{/snippet}

{#snippet message()}
	{#if body}<p class="sak-confirm-text">{body}</p>{/if}
	{#if details}{@render details()}{/if}
	<!-- `live`: this error is the result of the user pressing the button. -->
	{#if error}<Alert variant="error" size="sm" live>{error}</Alert>{/if}
{/snippet}

{#if layout === 'alert'}
	<dialog
		bind:this={dialog}
		class="sak-dialog sak-dialog-{size} sak-confirm-alert sak-confirm-tone-{tone}"
		aria-labelledby={titleId}
		onclose={handleAlertClose}
		oncancel={guardCancel}
	>
		<div class="sak-confirm-main">
			<span class="sak-confirm-mark" aria-hidden="true">
				{#if mark}
					{@render mark()}
				{:else if tone === 'primary'}
					<svg
						viewBox="0 0 24 24"
						width="22"
						height="22"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<circle cx="12" cy="12" r="9" />
						<path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6" />
						<path d="M12 17.5h.01" />
					</svg>
				{:else}
					<svg
						viewBox="0 0 24 24"
						width="22"
						height="22"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path
							d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"
						/>
						<path d="M12 9v4" />
						<path d="M12 17h.01" />
					</svg>
				{/if}
			</span>
			<div class="sak-confirm-content">
				<h2 id={titleId} class="sak-confirm-title">{title}</h2>
				{@render message()}
			</div>
			<span class="sak-confirm-close">
				<Button
					variant="ghost"
					size="sm"
					shape="square"
					ariaLabel={closeLabel}
					disabled={busy}
					onclick={cancel}
				>
					✕
				</Button>
			</span>
		</div>
		<div class="sak-dialog-footer">{@render actions()}</div>
	</dialog>
{:else}
	<!-- `showClose={!busy}`: Dialog's own ✕ closes unconditionally, so it goes
	     away for the length of the request instead. -->
	<Dialog
		bind:dialog
		bind:open
		{title}
		{closeLabel}
		{size}
		showClose={!busy}
		{onclose}
		oncancel={guardCancel}
	>
		<DialogBody class="sak-confirm-body">{@render message()}</DialogBody>
		<DialogFooter>{@render actions()}</DialogFooter>
	</Dialog>
{/if}

<style>
	:global(.sak-confirm-body) {
		display: grid;
		gap: 0.75rem;
	}

	.sak-confirm-text {
		margin: 0;
		font-size: var(--sak-font-size-md, 0.875rem);
		line-height: 1.55;
		color: var(--sak-text-muted, #475569);
		overflow-wrap: anywhere;
		/* A message may carry a paragraph break of its own. */
		white-space: pre-line;
	}

	/* The alert layout's message band is the one that scrolls, exactly as
	   `.sak-dialog-body` does in the ordinary layout (see dialog.css). */
	.sak-confirm-main {
		position: relative;
		display: flex;
		gap: 1rem;
		min-height: 0;
		flex: 1 1 auto;
		overflow-y: auto;
		padding: var(--sak-dialog-body-pad-y, 1.5rem) var(--sak-dialog-pad-x, 1.5rem) 1.25rem;
	}

	/* The ring is a translucent copy of the disc, so it follows whatever colour
	   an app gives the disc without a token of its own. */
	.sak-confirm-mark {
		display: grid;
		flex-shrink: 0;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		border-radius: var(--sak-radius-pill, 9999px);
		background: var(--sak-confirm-mark-bg, #eef2ff);
		color: var(--sak-confirm-mark-text, #3730a3);
		box-shadow: 0 0 0 6px color-mix(in srgb, var(--sak-confirm-mark-bg, #eef2ff) 45%, transparent);
	}

	.sak-confirm-tone-danger .sak-confirm-mark {
		background: var(--sak-confirm-danger-mark-bg, #fef2f2);
		color: var(--sak-confirm-danger-mark-text, #b91c1c);
		box-shadow: 0 0 0 6px
			color-mix(in srgb, var(--sak-confirm-danger-mark-bg, #fef2f2) 45%, transparent);
	}

	.sak-confirm-tone-warning .sak-confirm-mark {
		background: var(--sak-confirm-warning-mark-bg, #fffbeb);
		color: var(--sak-confirm-warning-mark-text, #92400e);
		box-shadow: 0 0 0 6px
			color-mix(in srgb, var(--sak-confirm-warning-mark-bg, #fffbeb) 45%, transparent);
	}

	.sak-confirm-content {
		display: grid;
		flex: 1;
		min-width: 0;
		align-content: start;
		gap: 0.5rem;
		padding-top: 0.125rem;
		/* Room for the ✕ in the corner. */
		padding-inline-end: 1.5rem;
	}

	.sak-confirm-title {
		margin: 0;
		font-size: var(--sak-dialog-title-size, 1.125rem);
		font-weight: 600;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}

	.sak-confirm-close {
		position: absolute;
		top: 0.75rem;
		inset-inline-end: 0.75rem;
	}
</style>
