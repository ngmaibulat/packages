<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../icon/Icon.svelte';
	import { closeGuard, type BeforeClose } from './closeGuard';

	// A panel from the bottom edge, for a short task on a phone. The same bet as
	// Drawer: a native <dialog> gives the focus trap, the inert page, Escape and
	// the top layer. Drawer stays the panel at a side, with the height of the page;
	// a sheet is as high as its content.

	let {
		open = $bindable(false),
		title,
		closeLabel,
		class: className = '',
		onclose,
		onbeforeclose,
		footer,
		children
	}: {
		open?: boolean;
		title: string;
		/** Accessible name of the ✕. */
		closeLabel: string;
		class?: string;
		onclose?: () => void;
		/**
		 * Asked before a person closes the window by ✕ or Escape, or by a press outside. `false`, or a
		 * promise of it, keeps it open. Closing by the program is never asked.
		 */
		onbeforeclose?: BeforeClose;
		/** Stays in view under content that scrolls: the main action. */
		footer?: Snippet;
		children: Snippet;
	} = $props();

	let el = $state<HTMLDialogElement | null>(null);
	const uid = $props.id();

	$effect(() => {
		if (!el) return;
		if (open && !el.open) el.showModal();
		else if (!open && el.open) el.close();
	});

	const guard = closeGuard(
		() => el,
		() => ({ onbeforeclose })
	);
	$effect(guard.watch);

	// A press that began inside, such as selecting text, does not close.
	let pressedScrim = false;
</script>

<dialog
	bind:this={el}
	class={['sak-sheet', className]}
	aria-labelledby="{uid}-title"
	oncancel={guard.oncancel}
	onclose={() => {
		guard.closed();
		open = false;
		onclose?.();
	}}
	onpointerdown={(event) => (pressedScrim = event.target === el)}
	onclick={(event) => {
		if (event.target === el && pressedScrim) guard.request('outside');
		pressedScrim = false;
	}}
>
	<div class="sak-sheet-panel">
		<div class="sak-sheet-head">
			<h2 id="{uid}-title">{title}</h2>
			<button type="button" aria-label={closeLabel} onclick={() => guard.request('close')}>
				<Icon name="close" size="1.125rem" />
			</button>
		</div>
		<div class="sak-sheet-body">{@render children()}</div>
		{#if footer}<div class="sak-sheet-foot">{@render footer()}</div>{/if}
	</div>
</dialog>

<style>
	.sak-sheet {
		width: 100%;
		max-width: 100%;
		height: 100dvh;
		max-height: 100dvh;
		margin: 0;
		padding: 0;
		border: 0;
		overflow: hidden;
		background: transparent;
	}

	.sak-sheet[open] {
		display: flex;
		align-items: flex-end;
		justify-content: center;
	}

	.sak-sheet::backdrop {
		background: var(--sak-dialog-backdrop, rgb(15 23 42 / 0.5));
	}

	.sak-sheet-panel {
		display: flex;
		flex-direction: column;
		width: 100%;
		max-width: 40rem;
		/* A strip of the page stays visible: it says that there is a way back. */
		max-height: calc(100dvh - 3rem);
		border-radius: var(--sak-radius-lg, 1rem) var(--sak-radius-lg, 1rem) 0 0;
		background: var(--sak-surface, #ffffff);
		color: var(--sak-foreground, #020617);
		box-shadow: var(--sak-dialog-shadow, 0 25px 50px -12px rgb(15 23 42 / 0.25));
		transition: translate 180ms ease;
	}

	@starting-style {
		.sak-sheet[open] .sak-sheet-panel {
			translate: 0 100%;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sak-sheet-panel {
			transition: none;
		}
	}

	.sak-sheet-head {
		display: flex;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
		padding: 0.5rem 0.5rem 0.5rem 1rem;
	}

	h2 {
		flex: 1;
		min-width: 0;
		margin: 0;
		font-size: var(--sak-font-size-lg, 1rem);
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.sak-sheet-head button {
		display: grid;
		flex: none;
		place-items: center;
		width: var(--sak-height-lg, 2.75rem);
		height: var(--sak-height-lg, 2.75rem);
		border: 0;
		border-radius: var(--sak-radius-md, 0.75rem);
		background: transparent;
		color: inherit;
		cursor: pointer;
	}

	.sak-sheet-head button:hover {
		background: var(--sak-surface-strong, #f1f5f9);
	}

	.sak-sheet-head button:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: -2px;
	}

	.sak-sheet-body {
		flex: 1 1 auto;
		min-height: 0;
		padding: 0.25rem 1rem 1rem;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.sak-sheet-foot {
		padding: 0.5rem 1rem;
	}

	/* The last part stands above the bar of the phone. */
	.sak-sheet-panel > :last-child {
		padding-bottom: calc(1rem + env(safe-area-inset-bottom));
	}
</style>
