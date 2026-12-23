<script lang="ts">
	import type { Snippet } from 'svelte';

	// One term and its value, inside a DescriptionList.

	let {
		term,
		value,
		class: className = '',
		children
	}: {
		term: string;
		value?: string | number;
		/** Lands on the value. */
		class?: string;
		/** The value, when it is more than text. Wins over `value`. */
		children?: Snippet;
	} = $props();
</script>

<div class="sak-dl-item">
	<dt class="sak-dl-term">{term}</dt>
	<dd class={['sak-dl-value', className]}>
		{#if children}{@render children()}{:else}{value ?? ''}{/if}
	</dd>
</div>

<style>
	.sak-dl-item {
		min-width: 0;
	}

	.sak-dl-term {
		color: var(--sak-text-subtle, #64748b);
	}

	.sak-dl-value {
		min-width: 0;
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
