<script lang="ts">
	import type { Snippet } from 'svelte';
	import Chip from './Chip.svelte';

	// A compact read-out of a multi-selection: the first `max` names as chips,
	// then "+N more", then whatever the caller puts after them (typically the
	// button that opens a MultiSelectDialog). Labels are props, as everywhere.

	let {
		items,
		max = 6,
		moreLabel,
		emptyLabel,
		chip,
		children,
		class: className = ''
	}: {
		items: { id: string; label: string }[];
		max?: number;
		/** Receives how many were not shown as chips. */
		moreLabel: (hidden: number) => string;
		emptyLabel: string;
		/** A chip's content (default: its label). */
		chip?: Snippet<[{ id: string; label: string }]>;
		children?: Snippet;
		class?: string;
	} = $props();

	const shown = $derived(items.slice(0, max));
	const hidden = $derived(Math.max(0, items.length - max));
</script>

<div class="sak-chips {className}">
	{#if items.length === 0}
		<span class="sak-chips-empty">{emptyLabel}</span>
	{:else}
		<ul class="sak-chips-list">
			{#each shown as it (it.id)}
				<li class="sak-chips-item">
					<Chip size="md">
						{#if chip}{@render chip(it)}{:else}{it.label}{/if}
					</Chip>
				</li>
			{/each}
			{#if hidden > 0}
				<li class="sak-chips-more">{moreLabel(hidden)}</li>
			{/if}
		</ul>
	{/if}
	{@render children?.()}
</div>

<style>
	.sak-chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
	}
	.sak-chips-list {
		display: contents;
		list-style: none;
	}
	.sak-chips-item {
		display: flex;
		max-width: 100%;
	}
	/* "+N more" is a count, not a value, so it is not a Chip: the same box as
	   an md chip, without the fill. */
	.sak-chips-more {
		display: inline-flex;
		align-items: center;
		padding: 0.125rem 0.5rem;
		border: 1px solid var(--sak-border, #e2e8f0);
		border-radius: var(--sak-radius-pill, 9999px);
		font-size: var(--sak-font-size-sm, 0.8125rem);
		color: var(--sak-text-subtle, #64748b);
	}
	.sak-chips-empty {
		font-size: var(--sak-font-size-sm, 0.8125rem);
		color: var(--sak-text-subtle, #64748b);
	}
</style>
