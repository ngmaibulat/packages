<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import Button from '../controls/Button.svelte';
	import Icon from '../icon/Icon.svelte';
	import Menu from '../overlay/Menu.svelte';
	import type { MenuItem } from '../overlay/menu';

	// What can be done with the chosen rows. On a wide screen it takes the place of
	// `idle`, the row with the search and the filters, which keeps its height: the
	// rows below do not move. On a phone it stands at the bottom, under the thumb.
	//
	// Keep it mounted while nothing is chosen: the number is read by a screen reader
	// from a live region, and one that arrives together with its text is not read.

	let {
		count,
		countLabel,
		label,
		idle,
		children,
		more = [],
		moreLabel,
		onmore,
		note,
		allLabel,
		onselectall,
		clearLabel,
		onclear,
		focusAfter,
		class: className = ''
	}: {
		/** How many are chosen. The bar is drawn while it is more than 0. */
		count: number;
		countLabel: (count: number) => string;
		/** Names the bar, such as "Actions with the chosen rows". */
		label: string;
		/** What stands here while nothing is chosen. */
		idle?: Snippet;
		/** The main buttons, never in the menu. */
		children?: Snippet;
		/** Further actions: buttons while there is room, a menu otherwise. */
		more?: MenuItem[];
		/** The button of that menu. Needed with `more`. */
		moreLabel?: string;
		/** Receives the `key` of an item of `more`. */
		onmore?: (key: string) => void;
		/** One line on why something cannot be done now. */
		note?: string;
		/** "Select all found: 48". Only where the actions can really reach them all. */
		allLabel?: string;
		onselectall?: () => void;
		clearLabel: string;
		onclear: () => void;
		/** Where the focus goes after the choice is cleared. Default: before the list. */
		focusAfter?: () => HTMLElement | null | undefined;
		class?: string;
	} = $props();

	let rootEl = $state<HTMLElement>();
	let barEl = $state<HTMLElement>();
	let width = $state(0);
	/** The width that the buttons need, once they did not fit. */
	let needed = $state(0);
	const compact = $derived(width > 0 && width < needed);
	const shown = $derived(count > 0);

	$effect(() => {
		// Another text or another action: measure again.
		void [more, countLabel(count), allLabel, note];
		needed = 0;
	});
	$effect(() => {
		if (!barEl) return;
		const watch = new ResizeObserver(() => (width = barEl?.clientWidth ?? 0));
		watch.observe(barEl);
		return () => watch.disconnect();
	});
	$effect(() => {
		if (!barEl || needed || !more.length || !width) return;
		if (barEl.scrollWidth > barEl.clientWidth) needed = barEl.scrollWidth;
	});

	async function clear() {
		onclear();
		await tick();
		(focusAfter?.() ?? rootEl)?.focus({ preventScroll: true });
	}
</script>

<div
	bind:this={rootEl}
	class={['sak-selbar-root', shown && 'sak-selbar-on', className]}
	tabindex="-1"
>
	<span class="sak-selbar-say" role="status">{shown ? countLabel(count) : ''}</span>
	{#if idle}<div class="sak-selbar-idle">{@render idle()}</div>{/if}
	{#if shown}
		<div bind:this={barEl} class="sak-selbar" role="toolbar" aria-label={label}>
			<b class="sak-selbar-count" aria-hidden="true">{countLabel(count)}</b>
			{@render children?.()}
			{#if more.length && compact}
				<Menu
					label={moreLabel ?? ''}
					items={more}
					size="sm"
					variant="secondary"
					onselect={(key) => onmore?.(key)}
				/>
			{:else}
				{#each more as item (item.key)}
					<Button
						size="sm"
						variant={item.tone === 'danger' ? 'danger' : 'secondary'}
						href={item.href}
						disabled={item.disabled}
						disabledReason={item.disabledReason}
						onclick={() => {
							if (item.href === undefined) onmore?.(item.key);
						}}
					>
						{@render item.icon?.()}{item.label}
					</Button>
				{/each}
			{/if}
			{#if allLabel && onselectall}
				<Button size="sm" variant="link" onclick={onselectall}>{allLabel}</Button>
			{/if}
			{#if note}<span class="sak-selbar-note">{note}</span>{/if}
			<button
				type="button"
				class="sak-selbar-x"
				aria-label={clearLabel}
				title={clearLabel}
				onclick={clear}
			>
				<Icon name="close" size="1rem" />
			</button>
		</div>
	{/if}
</div>

<style>
	.sak-selbar-root {
		position: relative;
		display: grid;
		min-width: 0;
	}

	.sak-selbar-root:focus {
		outline: none;
	}

	.sak-selbar-root > * {
		grid-area: 1 / 1;
		min-width: 0;
	}

	.sak-selbar-say {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.sak-selbar {
		box-sizing: border-box;
		display: flex;
		align-self: start;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
		min-height: 3rem;
		padding: 0.25rem 0.375rem 0.25rem 0.875rem;
		overflow: clip;
		overflow-clip-margin: 4px;
		border: 1px solid var(--sak-border-strong, #cbd5e1);
		border-radius: var(--sak-radius-md, 0.625rem);
		background: var(--sak-selection-surface, var(--sak-surface, #fff));
		color: var(--sak-foreground, #020617);
		font-size: var(--sak-font-size-md, 0.875rem);
		white-space: nowrap;
		pointer-events: auto;
	}

	.sak-selbar > :global(*) {
		flex: none;
	}

	.sak-selbar > .sak-selbar-count {
		margin-inline-end: 0.5rem;
		font-weight: 600;
	}

	.sak-selbar > .sak-selbar-note {
		flex: 0 1 auto;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--sak-text-muted, #475569);
	}

	.sak-selbar-x {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2rem;
		height: 2rem;
		margin-inline-start: auto;
		padding: 0;
		border: 0;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: transparent;
		color: var(--sak-text-muted, #475569);
		cursor: pointer;
	}

	.sak-selbar-x:hover {
		background: var(--sak-surface-strong, #f1f5f9);
		color: var(--sak-foreground, #020617);
	}

	.sak-selbar-x:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
	}

	@media (min-width: 40rem) {
		/* `idle` keeps its place, and the bar stays in view while the page scrolls. The empty part of a
		   high `idle` lets a press through to the rows under it. */
		.sak-selbar-on {
			position: sticky;
			top: var(--sak-selection-top, 0.25rem);
			z-index: 20;
			pointer-events: none;
		}

		.sak-selbar-on > .sak-selbar-idle {
			visibility: hidden;
		}
	}

	@media (max-width: 39.99rem) {
		.sak-selbar {
			position: fixed;
			inset-inline: 0;
			bottom: 0;
			z-index: 30;
			min-height: 3.5rem;
			padding-bottom: calc(0.25rem + env(safe-area-inset-bottom, 0px));
			border-width: 1px 0 0;
			border-radius: 0;
			box-shadow: 0 -4px 16px rgb(15 23 42 / 0.12);
		}

		.sak-selbar-x {
			width: 2.75rem;
			height: 2.75rem;
		}

		/* The last row must not end under the bar. */
		:global(body:has(.sak-selbar)) {
			padding-bottom: calc(4rem + env(safe-area-inset-bottom, 0px));
		}
	}
</style>
