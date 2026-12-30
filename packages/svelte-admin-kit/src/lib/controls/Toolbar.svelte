<script module lang="ts">
	export type ToolbarItem = {
		key: string;
		label: string;
		/** Set (true or false) on what can be on: the present tool, an open panel. */
		pressed?: boolean;
		disabled?: boolean;
		/** Why it cannot be used now: disables it, and is shown on hover, focus and a tap. */
		disabledReason?: string;
		/** A number at the corner. 0 draws nothing. */
		badge?: number;
		/** What the badge counts, read after the label. Receives the number. */
		badgeLabel?: (count: number) => string;
		/** A gap before this item. */
		gap?: boolean;
		/** The words beside the icon, also in a toolbar without words. */
		wide?: boolean;
	};
</script>

<script lang="ts" generics="T extends ToolbarItem">
	import type { Snippet } from 'svelte';
	import ReasonTip from '../overlay/ReasonTip.svelte';
	import { moveIn } from './roving';

	// Tools as data. One stop for Tab, and arrows between the tools, as the
	// toolbar pattern asks: eleven tools are not eleven stops on the way to the page.
	//
	// A disabled tool keeps its place in that order and says that it is off, so
	// undo does not come and go under the reader's keys.

	let {
		items,
		icon,
		label,
		onselect,
		orientation = 'horizontal',
		size = 'md',
		words = 'none',
		floating = false,
		class: className = ''
	}: {
		items: readonly T[];
		/** Draws the sign of an item. Its name comes from `label`. */
		icon: Snippet<[item: T]>;
		/** Names the toolbar. */
		label: string;
		/** `keyboard`: Enter or Space, so there is no point where the pointer was. */
		onselect: (key: string, keyboard: boolean) => void;
		orientation?: 'horizontal' | 'vertical';
		/** `touch` is 44px at least. */
		size?: 'md' | 'touch';
		/** `below`: the bar at the foot of a phone, each tool with its word, all equally wide. */
		words?: 'none' | 'below';
		/** With a border and a shadow, for a bar over other content. The caller places it. */
		floating?: boolean;
		class?: string;
	} = $props();

	let root = $state<HTMLElement>();
	let last = $state<string | null>(null);
	const buttons = $state<Record<string, HTMLButtonElement | undefined>>({});
	/** The one that Tab comes to. */
	const stop = $derived(
		(items.find((i) => i.key === last) ?? items.find((i) => i.pressed) ?? items[0])?.key
	);

	function onkeydown(event: KeyboardEvent) {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const all = [...(root?.querySelectorAll('button') ?? [])];
		const at = all.indexOf(event.target as HTMLButtonElement);
		const next =
			at < 0
				? null
				: moveIn(event.key, at, all.length, orientation === 'vertical' ? 'column' : 'row');
		if (next === null) return;
		event.preventDefault();
		event.stopPropagation();
		all[next].focus();
	}
</script>

<div
	bind:this={root}
	class={['sak-toolbar', orientation, size, { floating, words: words === 'below' }, className]}
	role="toolbar"
	aria-label={label}
	aria-orientation={orientation}
	tabindex="-1"
	{onkeydown}
>
	{#each items as item (item.key)}
		<button
			bind:this={buttons[item.key]}
			type="button"
			class={{ gap: item.gap, wide: item.wide }}
			title={words === 'below' || item.wide || item.disabledReason ? undefined : item.label}
			aria-label={item.badge && item.badgeLabel
				? `${item.label}: ${item.badgeLabel(item.badge)}`
				: item.label}
			aria-pressed={item.pressed}
			aria-disabled={item.disabled || !!item.disabledReason || undefined}
			tabindex={item.key === stop ? 0 : -1}
			onfocus={() => (last = item.key)}
			onclick={(event) => {
				if (!item.disabled && !item.disabledReason) onselect(item.key, event.detail === 0);
			}}
		>
			{@render icon(item)}
			{#if words === 'below' || item.wide}<span class="word" aria-hidden="true">
					{item.label}
				</span>{/if}
			{#if item.badge}<span class="badge" aria-hidden="true">{item.badge}</span>{/if}
		</button>
		{#if item.disabledReason}
			<ReasonTip anchor={buttons[item.key]} text={item.disabledReason} />
		{/if}
	{/each}
</div>

<style>
	.sak-toolbar {
		--cell: var(--sak-height-sm, 2rem);
		display: flex;
		align-items: center;
		gap: 0.125rem;
	}

	.touch {
		--cell: var(--sak-height-lg, 2.75rem);
	}

	.vertical {
		flex-direction: column;
	}

	.floating {
		padding: 0.25rem;
		border: 1px solid var(--sak-border, #e2e8f0);
		border-radius: var(--sak-radius-md, 0.75rem);
		background: var(--sak-surface, #ffffff);
		box-shadow: 0 2px 8px rgb(0 0 0 / 0.12);
	}

	button {
		position: relative;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		gap: 0.375rem;
		min-width: var(--cell);
		height: var(--cell);
		padding: 0;
		border: 0;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: transparent;
		color: var(--sak-foreground, #020617);
		font: inherit;
		font-size: var(--sak-font-size-md, 0.875rem);
		cursor: pointer;
	}

	.wide {
		padding-inline: 0.625rem;
		font-weight: 500;
	}

	.horizontal .gap {
		margin-inline-start: 0.5rem;
	}

	.vertical .gap {
		margin-block-start: 0.5rem;
	}

	button:hover {
		background: var(--sak-surface-strong, #f1f5f9);
	}

	button[aria-pressed='true'] {
		background: var(--sak-selected-bg, #dbeafe);
		color: var(--sak-selected-text, #1e40af);
	}

	button[aria-disabled='true'] {
		background: transparent;
		opacity: var(--sak-disabled-opacity, 0.55);
		cursor: default;
	}

	button:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: 1px;
	}

	.words {
		align-items: stretch;
	}

	.words button {
		flex: 1 1 0;
		flex-direction: column;
		gap: 0.125rem;
		min-width: 0;
		height: auto;
		min-height: 3.25rem;
		font-size: var(--sak-font-size-2xs, 0.6875rem);
	}

	.words .word {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.badge {
		position: absolute;
		top: 0.125rem;
		left: calc(50% + 0.25rem);
		min-width: 1.0625rem;
		padding: 0 0.25rem;
		border-radius: var(--sak-radius-pill, 9999px);
		background: var(--sak-primary-bg, #0f172a);
		color: var(--sak-primary-text, #ffffff);
		font-size: var(--sak-font-size-2xs, 0.6875rem);
		font-weight: 600;
		line-height: 1.0625rem;
	}
</style>
