<script lang="ts">
	import type { Snippet } from 'svelte';
	import Button from '../controls/Button.svelte';
	import { closeGuard, type BeforeClose } from './closeGuard';
	import './dialog.css';

	// A native <dialog> with the title bar and close button every modal needs.
	//
	// Native rather than a hand-built overlay on purpose: the platform already
	// gives focus trapping, inertness of the page behind, Escape-to-close and
	// top-layer stacking, none of which is worth reimplementing.
	//
	// The body and footer are NOT rendered here. They are separate components
	// (DialogBody/DialogFooter) because a dialog that submits a form needs the
	// <form> to wrap both of them — and a component that rendered the footer
	// itself would force the submit button outside the form it submits, leaving
	// every such call site to reconnect them with a `form="…"` attribute. The
	// split costs one import and keeps the markup honest.

	// THERE ARE TWO WAYS TO DRIVE THIS, AND A CALL SITE MUST PICK ONE.
	//
	//   bind:dialog — you hold the element and call showModal()/close().
	//   bind:open   — you hold a boolean and the dialog follows it.
	//
	// `open` is the friendlier one and was added second, so it cannot simply
	// default to `false`: a caller using only `bind:dialog` would then own a
	// prop permanently reading "closed", and the sync effect below would race to
	// close the dialog they had just opened by hand. It therefore defaults to
	// `undefined`, which is the one value that means "this call site does not
	// drive me this way", and the effect does nothing until it is not that.
	//
	// It has to be $bindable rather than a plain input, because Escape and a
	// backdrop dismissal are closes the BROWSER performs. A parent still holding
	// `open === true` after one of those can never reopen the dialog — the
	// boolean never changes, so no effect ever re-runs.

	let {
		dialog = $bindable<HTMLDialogElement | undefined>(),
		open = $bindable<boolean | undefined>(undefined),
		title,
		closeLabel,
		size = 'md',
		showClose = true,
		class: className = '',
		onclose,
		oncancel,
		onbeforeclose,
		children
	}: {
		dialog?: HTMLDialogElement;
		/** Two-way open state, as an alternative to driving `dialog` yourself. */
		open?: boolean;
		title: string;
		/** `xl` and `full` are for a work area in a window; on a phone they fill the screen. */
		size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
		class?: string;
		onclose?: () => void;
		oncancel?: (event: Event) => void;
		/**
		 * Asked before a person closes the window by ✕ or Escape. `false`, or a
		 * promise of it, keeps it open. Closing by the program is never asked.
		 */
		onbeforeclose?: BeforeClose<'close' | 'escape'>;
		children: Snippet;
	} & (
		| {
				showClose?: boolean;
				/** Accessible name for the close button — the glyph has none. */
				closeLabel: string;
		  }
		| { showClose: false; closeLabel?: undefined }
	) = $props();

	const titleId = $props.id();

	$effect(() => {
		if (open === undefined || !dialog) return;
		// Guarded both ways: showModal() on an already-open dialog throws, and
		// close() on a closed one fires a spurious `close` event.
		if (open && !dialog.open) dialog.showModal();
		else if (!open && dialog.open) dialog.close();
	});

	const guard = closeGuard(
		() => dialog,
		() => ({ onbeforeclose: onbeforeclose as BeforeClose | undefined, oncancel })
	);
	$effect(guard.watch);

	function handleClose() {
		guard.closed();
		if (open !== undefined) open = false;
		onclose?.();
	}
</script>

<dialog
	bind:this={dialog}
	class="sak-dialog sak-dialog-{size} {className}"
	aria-labelledby={titleId}
	onclose={handleClose}
	oncancel={guard.oncancel}
>
	<div class="sak-dialog-head">
		<h2 id={titleId} class="sak-dialog-title">{title}</h2>
		{#if showClose}
			<Button
				variant="ghost"
				size="sm"
				shape="square"
				ariaLabel={closeLabel}
				onclick={() => guard.request('close')}
			>
				✕
			</Button>
		{/if}
	</div>
	{@render children()}
</dialog>
