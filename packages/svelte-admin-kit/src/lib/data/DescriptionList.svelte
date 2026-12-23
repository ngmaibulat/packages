<script module lang="ts">
	export type DescriptionEntry = { key: string; term: string; value: string | number };
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import DescriptionItem from './DescriptionItem.svelte';

	// The facts of one record: terms and their values, as a real <dl>.
	//
	// An empty value stays empty. Whether that reads as a dash, as "none" or as a
	// missing row is for the caller to say.

	let {
		items,
		children,
		layout = 'inline',
		columns = 2,
		size = 'md',
		class: className = '',
		...rest
	}: {
		items?: readonly DescriptionEntry[];
		/** DescriptionItems, for values that are more than text. Drawn after `items`. */
		children?: Snippet;
		/** `inline`: the value beside its term. `stacked`: under it, in `columns`. Below 40rem both are one column. */
		layout?: 'inline' | 'stacked';
		columns?: 1 | 2 | 3 | 4;
		size?: 'sm' | 'md';
		class?: string;
		[key: string]: unknown;
	} = $props();
</script>

<dl
	{...rest}
	class={[
		`sak-dl sak-dl-${layout} sak-dl-${size}`,
		layout === 'stacked' && `sak-dl-cols-${columns}`,
		className
	]}
>
	{#each items ?? [] as item (item.key)}
		<DescriptionItem term={item.term} value={item.value} />
	{/each}
	{@render children?.()}
</dl>

<style>
	.sak-dl {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.5rem 1.5rem;
		margin: 0;
		color: var(--sak-foreground, #020617);
	}

	.sak-dl-md {
		font-size: var(--sak-font-size-md, 0.875rem);
	}

	.sak-dl-sm {
		row-gap: 0.25rem;
		font-size: var(--sak-font-size-xs, 0.75rem);
	}

	@media (min-width: 40rem) {
		/* A long term wraps rather than squeezing the values out. */
		.sak-dl-inline {
			grid-template-columns: fit-content(40%) minmax(0, 1fr);
			column-gap: 1rem;
		}

		.sak-dl-inline > :global(.sak-dl-item) {
			display: contents;
		}

		.sak-dl-cols-2 {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.sak-dl-cols-3 {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}

		.sak-dl-cols-4 {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
</style>
