<script module lang="ts">
	export type ToastTone = 'neutral' | 'success' | 'error';
	export type ToastPlacement = 'bottom' | 'bottom-end';
	/** Why the toast went away: its timer ran out, the reader closed it, or they pressed one of its actions. */
	export type ToastCloseReason = 'timeout' | 'dismiss' | 'action';
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../icon/Icon.svelte';

	// A short message that answers something the reader just did and then goes
	// away by itself: "Row deleted — Undo", "Saved", "Copied". It is not an
	// Alert: an alert stays where the thing it is about is, and a toast is about
	// an action whose screen has already moved on — the row it deleted is gone,
	// so there is no place left on the page to put the message.
	//
	// The live region is ALWAYS in the DOM, and only its content comes and goes.
	// A screen reader announces changes inside a region it already knows about;
	// a region inserted together with its text is announced late, or not at
	// all. So the outer element renders closed too, empty.
	//
	// The timer stops while the pointer is over the toast or focus is inside it,
	// and starts again in full when both leave. A toast whose only purpose is an
	// Undo button must not disappear from under the hand that is moving to it
	// (WCAG 2.2.1). `duration = 0` keeps it until it is closed.
	//
	// It reads only tokens that already exist: the surface is the foreground
	// colour and the text is the surface colour, which is the inverted look a
	// toast has, and a dark theme inverts it again by itself.
	//
	// It is not drawn in the top layer, so a toast shown while a modal dialog is
	// open sits under that dialog's backdrop. Show it after the dialog closes —
	// an Undo toast follows the confirmation, it does not appear inside it.

	let {
		open = $bindable(false),
		message,
		tone = 'neutral',
		placement = 'bottom',
		duration = 6000,
		actionLabel,
		onaction,
		secondaryLabel,
		onsecondary,
		closeLabel,
		onclose,
		class: className = '',
		children
	}: {
		open?: boolean;
		/** The text. `children` replaces it for rich content. */
		message?: string;
		tone?: ToastTone;
		placement?: ToastPlacement;
		/** Milliseconds before it closes by itself; 0 keeps it open. A new `message` restarts it. */
		duration?: number;
		/** The action, e.g. "Undo". Shown only together with `onaction`. */
		actionLabel?: string;
		onaction?: () => void;
		/** A second action after the first, e.g. "Open". Shown only together with `onsecondary`. */
		secondaryLabel?: string;
		onsecondary?: () => void;
		/** Accessible name of the ✕. Without it the toast has no ✕. */
		closeLabel?: string;
		onclose?: (reason: ToastCloseReason) => void;
		class?: string;
		children?: Snippet;
	} = $props();

	let hovered = $state(false);
	let focused = $state(false);

	function close(reason: ToastCloseReason) {
		if (!open) return;
		open = false;
		onclose?.(reason);
	}

	// The toast is removed from under the pointer that closed it, and a removed
	// element gets no `pointerleave`. Without this the next toast would believe
	// it is still being read and never close by itself.
	$effect(() => {
		if (open) return;
		hovered = false;
		focused = false;
	});

	$effect(() => {
		// `message` is read so that a second toast replacing the first while it
		// is still open gets its own full time.
		void message;
		if (!open || duration <= 0 || hovered || focused) return;
		const timer = setTimeout(() => close('timeout'), duration);
		return () => clearTimeout(timer);
	});

	const hasFirst = $derived(!!actionLabel && !!onaction);
	const hasSecond = $derived(!!secondaryLabel && !!onsecondary);

	function act(run: (() => void) | undefined) {
		run?.();
		close('action');
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && closeLabel) {
			event.stopPropagation();
			close('dismiss');
		}
	}

	function handleFocusOut(event: FocusEvent) {
		const next = event.relatedTarget as Node | null;
		if (!next || !(event.currentTarget as HTMLElement).contains(next)) focused = false;
	}
</script>

<div
	class="sak-toast-region sak-toast-{placement} {className}"
	role={tone === 'error' ? 'alert' : 'status'}
	aria-live={tone === 'error' ? 'assertive' : 'polite'}
	aria-atomic="true"
>
	{#if open}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class={['sak-toast', `sak-toast-${tone}`, hasFirst && hasSecond && 'sak-toast-two']}
			onpointerenter={() => (hovered = true)}
			onpointerleave={() => (hovered = false)}
			onfocusin={() => (focused = true)}
			onfocusout={handleFocusOut}
			onkeydown={handleKeydown}
		>
			{#if tone !== 'neutral'}
				<span class="sak-toast-icon" aria-hidden="true">
					<Icon name={tone === 'success' ? 'check' : 'alertCircle'} size="1rem" />
				</span>
			{/if}
			<span class="sak-toast-text">
				{#if children}{@render children()}{:else}{message}{/if}
			</span>
			{#if hasFirst}
				<button type="button" class="sak-toast-action" onclick={() => act(onaction)}>
					{actionLabel}
				</button>
			{/if}
			{#if hasSecond}
				<button type="button" class="sak-toast-action" onclick={() => act(onsecondary)}>
					{secondaryLabel}
				</button>
			{/if}
			{#if closeLabel}
				<button
					type="button"
					class="sak-toast-x"
					aria-label={closeLabel}
					onclick={() => close('dismiss')}
				>
					<Icon name="close" size="0.875rem" />
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.sak-toast-region {
		position: fixed;
		z-index: 60;
		inset-block-end: calc(1rem + env(safe-area-inset-bottom));
		display: flex;
		pointer-events: none;
	}

	.sak-toast-bottom {
		inset-inline: 1rem;
		justify-content: center;
	}

	.sak-toast-bottom-end {
		inset-inline-end: calc(1rem + env(safe-area-inset-right));
		max-width: calc(100vw - 2rem);
	}

	.sak-toast {
		pointer-events: auto;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		max-width: min(32rem, 100%);
		padding: 0.625rem 0.5rem 0.625rem 1rem;
		border-radius: var(--sak-radius-md, 0.75rem);
		background: var(--sak-foreground, #020617);
		color: var(--sak-surface, #ffffff);
		box-shadow: var(--sak-dialog-shadow, 0 25px 50px -12px rgb(15 23 42 / 0.25));
		font-size: var(--sak-font-size-sm, 0.8125rem);
		line-height: 1.4;
	}

	.sak-toast-icon {
		display: inline-flex;
		flex: 0 0 auto;
	}

	/* The tone is the icon's SHAPE, in the text colour. A green or red on the
	   inverted surface would need its own pair per theme, and colour alone
	   carries no meaning here anyway. */

	.sak-toast-text {
		flex: 1 1 auto;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.sak-toast-action,
	.sak-toast-x {
		flex: 0 0 auto;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 0;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: transparent;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}

	.sak-toast-action {
		padding: 0.375rem 0.625rem;
		font-weight: 700;
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}

	.sak-toast-x {
		width: 2rem;
		height: 2rem;
		opacity: 0.75;
	}

	.sak-toast-action:hover,
	.sak-toast-x:hover {
		background: color-mix(in srgb, currentColor 14%, transparent);
		opacity: 1;
	}

	.sak-toast-action:focus-visible,
	.sak-toast-x:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid currentColor;
		outline-offset: 1px;
	}

	/* Two buttons beside the text leave it one word per line on a phone. The text
	   takes its own line, up to the ✕. */
	@media (max-width: 40rem) {
		.sak-toast-two {
			position: relative;
			flex-wrap: wrap;
			row-gap: 0.25rem;
		}

		.sak-toast-two .sak-toast-text {
			flex-basis: calc(100% - 4.5rem);
		}

		.sak-toast-two .sak-toast-text:not(:has(~ .sak-toast-x)) {
			margin-inline-end: 0.5rem;
		}

		.sak-toast-two .sak-toast-x {
			position: absolute;
			inset-block-start: 0.375rem;
			inset-inline-end: 0.5rem;
		}

		.sak-toast-two:has(.sak-toast-x) .sak-toast-text {
			margin-inline-end: 2.25rem;
		}
	}

	.sak-toast {
		translate: 0;
		opacity: 1;
		transition:
			translate 160ms ease,
			opacity 160ms ease;
	}

	@starting-style {
		.sak-toast {
			translate: 0 0.5rem;
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sak-toast {
			transition: none;
		}
	}
</style>
