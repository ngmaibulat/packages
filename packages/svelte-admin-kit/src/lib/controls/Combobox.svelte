<script lang="ts">
	import ComboboxMany from './ComboboxMany.svelte';
	import ComboboxOne from './ComboboxOne.svelte';
	import type { ComboboxManyProps, ComboboxOneProps } from './comboboxTypes';

	// A field for choosing from a list too long to scan. One value: a button that states it, with a
	// panel. With `multiple`: chips and the search box in the field itself. Select stays the right
	// control for a short list.

	type Other = { [key: string]: unknown };
	let {
		multiple = false,
		value = $bindable(),
		...rest
	}: (ComboboxOneProps & Other) | (ComboboxManyProps & Other) = $props();

	const one = $derived(rest as unknown as Omit<ComboboxOneProps, 'multiple'>);
	const many = $derived(rest as unknown as Omit<ComboboxManyProps, 'multiple'>);
</script>

{#if multiple}
	<ComboboxMany
		{...many}
		bind:value={() => (value ?? []) as string[], (next: string[]) => (value = next)}
	/>
{:else}
	<ComboboxOne
		{...one}
		bind:value={() => (value ?? '') as string, (next: string) => (value = next)}
	/>
{/if}
