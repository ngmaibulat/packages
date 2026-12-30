<script lang="ts">
	import '../styles/touch.css';
	import Icon from '../icon/Icon.svelte';

	// The field over a list that is searched as one types. Internal: not exported.
	let {
		value = $bindable(''),
		label,
		onenter
	}: { value?: string; label: string; onenter?: () => void } = $props();
</script>

<div class="sak-search">
	<Icon name="search" size="1rem" />
	<input
		type="search"
		aria-label={label}
		placeholder={label}
		autocomplete="off"
		bind:value
		onkeydown={(event) => {
			if (event.key === 'Enter') {
				event.preventDefault();
				onenter?.();
			} else if (event.key === 'Escape' && value) {
				// The first one empties the field, the next one closes what is around it.
				event.stopPropagation();
				event.preventDefault();
				value = '';
			}
		}}
	/>
</div>

<style>
	.sak-search {
		display: flex;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
		min-height: var(--sak-height-md, 2.375rem);
		padding-inline: 0.625rem;
		border: 1px solid var(--sak-input-border, #cbd5e1);
		border-radius: var(--sak-radius-md, 0.75rem);
		background: var(--sak-input-bg, #ffffff);
		color: var(--sak-text-muted, #475569);
	}

	.sak-search:focus-within {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: 1px;
	}

	input {
		flex: 1;
		min-width: 0;
		border: 0;
		outline: none;
		background: transparent;
		color: var(--sak-input-text, #020617);
		font: inherit;
		font-size: var(--sak-font-size-md, 0.875rem);
	}

	input::placeholder {
		color: var(--sak-input-placeholder, #94a3b8);
	}
</style>
