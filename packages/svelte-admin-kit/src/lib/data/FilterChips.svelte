<script module lang="ts">
	export type FilterChip = { key: string; label: string };
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import Button from '../controls/Button.svelte';
	import Chip from './Chip.svelte';

	// The filters in force, each with a × that clears it, and one control that
	// clears them all. The caller owns the list: it changes `chips` in answer.

	let {
		chips,
		onremove,
		onreset,
		label,
		removeLabel,
		resetLabel,
		emptyLabel,
		class: className = ''
	}: {
		chips: readonly FilterChip[];
		/** Receives the chip's `key`. */
		onremove: (key: string) => void;
		onreset: () => void;
		/** Names the group, such as "Active filters". */
		label?: string;
		/** Names a chip's × button. Receives the chip's label. */
		removeLabel: (label: string) => string;
		resetLabel: string;
		/** Shown while there are no chips. */
		emptyLabel?: string;
		class?: string;
	} = $props();

	let rootEl = $state<HTMLElement>();
	/** Where the chip was whose button is about to go, taking the focus with it. */
	let removedAt: number | null = null;

	$effect(() => {
		const count = chips.length;
		if (removedAt === null) return;
		const at = removedAt;
		removedAt = null;
		void tick().then(() => {
			const focused = document.activeElement;
			if (focused && focused !== document.body && !rootEl?.contains(focused)) return;
			// The chips' own buttons and then the reset button: after the last chip
			// the focus lands on "reset", and without chips on the row itself.
			const next = rootEl?.querySelectorAll<HTMLElement>('button')[Math.min(at, count)];
			(count > 0 && next ? next : rootEl)?.focus();
		});
	});
</script>

<div
	bind:this={rootEl}
	class={['sak-filters', className]}
	role="group"
	aria-label={label}
	tabindex="-1"
>
	{#each chips as chip, index (chip.key)}
		<Chip
			size="md"
			label={chip.label}
			removeLabel={removeLabel(chip.label)}
			onremove={() => {
				removedAt = index;
				onremove(chip.key);
			}}
		/>
	{/each}
	{#if chips.length > 0}
		<Button
			variant="link"
			onclick={() => {
				removedAt = 0;
				onreset();
			}}
		>
			{resetLabel}
		</Button>
	{:else if emptyLabel}
		<span class="sak-filters-empty">{emptyLabel}</span>
	{/if}
</div>

<style>
	.sak-filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
	}

	/* Only ever focused by the script above, never by Tab. */
	.sak-filters:focus {
		outline: none;
	}

	.sak-filters-empty {
		font-size: var(--sak-font-size-md, 0.875rem);
		color: var(--sak-text-subtle, #64748b);
	}
</style>
