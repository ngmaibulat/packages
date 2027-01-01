<script lang="ts">
	import Button from './Button.svelte';

	// A yes/no filter as one button, with the number of rows it would leave.

	let {
		label,
		count,
		on,
		disabled = false,
		onclick
	}: {
		label: string;
		/** Left out where nobody counted. */
		count?: number;
		on: boolean;
		disabled?: boolean;
		onclick: () => void;
	} = $props();
</script>

<Button appearance="toggle" ariaPressed={on} {disabled} {onclick}>
	{label}
	{#if count !== undefined}<span class={['sak-flag-count', { 'sak-flag-count-on': on }]}>
			{count}
		</span>{/if}
</Button>

<style>
	.sak-flag-count {
		display: inline-flex;
		min-width: 1.25rem;
		justify-content: center;
		border-radius: 9999px;
		padding-inline: 0.375rem;
		font-size: var(--sak-font-size-xs, 0.75rem);
		color: var(--sak-text-muted, #475569);
	}

	.sak-flag-count-on {
		background: var(--sak-selected-text, #1e40af);
		color: var(--sak-surface, #ffffff);
	}
</style>
