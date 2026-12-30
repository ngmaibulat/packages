<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { floating, type Anchor, type CloseReason } from './floating';
	import type { PlacementSide } from './position';
	import Sheet from './Sheet.svelte';

	// A panel of any content, tied to something that is not its own button: a word of a text, a mark
	// of a chart, a cell. For a button with a panel use Popover.
	//
	// It goes to the other side when there is no room, never leaves the window, and closes when its
	// anchor leaves the page.

	type Props = {
		open?: boolean;
		anchor: Anchor | undefined;
		/** The side that is tried first. `over` covers the anchor, corner on corner. */
		placement?: PlacementSide;
		align?: 'start' | 'end';
		/** Any CSS length. Never wider than the screen. */
		width?: string;
		/** At least as wide as the anchor, and at least this many pixels. */
		minWidth?: number;
		/** In pixels. It is never higher than the room there is. */
		maxHeight?: number;
		/**
		 * `panel` moves the focus in and gives it back; tabbing out closes. `keep` leaves it where it
		 * is, for a button at selected text.
		 */
		focus?: 'panel' | 'keep';
		/** Close when the anchor may have moved, instead of following it. */
		closeOnMove?: boolean;
		/** Only the program closes it: Escape and a press outside stay with the page. */
		persistent?: boolean;
		/** Names the panel. */
		ariaLabel: string;
		class?: string;
		onclose?: (reason: CloseReason) => void;
		children: Snippet;
	};
	/** Below 40rem the same content is a Sheet, and that one has a ✕ to name. */
	type OnPhone =
		{ sheetOnPhone?: false; closeLabel?: string } | { sheetOnPhone: true; closeLabel: string };

	let {
		open = $bindable(false),
		anchor,
		placement = 'below',
		align = 'start',
		width = '16rem',
		minWidth,
		maxHeight,
		focus = 'panel',
		closeOnMove = false,
		persistent = false,
		sheetOnPhone = false,
		closeLabel = '',
		ariaLabel,
		class: className = '',
		onclose,
		children
	}: Props & OnPhone = $props();

	let panelEl = $state<HTMLElement>();
	/** Decided at opening: turning the phone does not throw away what was typed. */
	let asSheet = $state(false);
	$effect.pre(() => {
		if (open) {
			asSheet = untrack(() => sheetOnPhone) && window.matchMedia('(width < 40rem)').matches;
		}
	});

	function close(reason: CloseReason) {
		if (!open) return;
		open = false;
		onclose?.(reason);
	}

	// `bind:this` empties the variable of an element that leaves the page, before anything else
	// can see that it has gone.
	let tied = false;
	$effect(() => {
		if (!open) tied = false;
		else if (anchor) tied = true;
		else if (tied) untrack(() => close('removed'));
	});

	$effect(() => {
		if (!panelEl) return;
		return floating(panelEl, () => ({
			anchor,
			placement,
			align,
			minWidth,
			maxHeight,
			closeOnMove,
			persistent,
			onclose: close
		}));
	});

	// Once for an opening, and after the effect above: what is not shown yet cannot take focus.
	$effect(() => {
		const panel = panelEl;
		if (!panel || untrack(() => focus) !== 'panel') return;
		const before = document.activeElement;
		// A child may have chosen its own field already.
		if (!panel.contains(before)) {
			const first = panel.querySelector<HTMLElement>(
				'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"], [contenteditable="true"]'
			);
			(first ?? panel).focus({ preventScroll: true });
		}
		return () => {
			// Only a focus that was in the panel, and fell to the page with it, is given back.
			const now = document.activeElement;
			if (now && now !== document.body && !panel.contains(now)) return;
			// A mark of a chart is a link inside an SVG.
			if (before instanceof HTMLElement || before instanceof SVGElement) {
				if (before.isConnected) before.focus({ preventScroll: true });
			}
		};
	});

	function onfocusout(event: FocusEvent) {
		// `null` is the window losing focus, or a press on something unfocusable.
		const next = event.relatedTarget as Node | null;
		if (focus !== 'panel' || persistent || !next || panelEl?.contains(next)) return;
		if (anchor instanceof Element && anchor.contains(next)) return;
		close('outside');
	}
</script>

{#if open && asSheet}
	<Sheet open title={ariaLabel} {closeLabel} class={className} onclose={() => close('escape')}>
		{@render children()}
	</Sheet>
{:else if open}
	<div
		bind:this={panelEl}
		class={['sak-float sak-floating-panel', className]}
		role={focus === 'panel' ? 'dialog' : 'group'}
		aria-label={ariaLabel}
		tabindex="-1"
		style:width
		{onfocusout}
	>
		{@render children()}
	</div>
{/if}

<style>
	.sak-floating-panel {
		padding: 0.75rem;
	}

	.sak-floating-panel:focus {
		outline: none;
	}
</style>
