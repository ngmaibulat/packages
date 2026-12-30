<script lang="ts" generics="Multiple extends boolean = false">
	import ComboboxMany from './ComboboxMany.svelte';
	import ComboboxOne from './ComboboxOne.svelte';
	import type { ComboboxManyProps, ComboboxOneProps } from './comboboxTypes';

	// A field for choosing from a list too long to scan. One value: a button that states it, with a
	// panel. With `multiple`: chips and the search box in the field itself. Select stays the right
	// control for a short list.

	// Generic, not a union: with a union TypeScript does not find the parameters of a caller's
	// `onchange` while `multiple` is absent (`src/tests/types/ComboboxCallers.svelte`).
	type Props = { multiple?: Multiple; [key: string]: unknown } & (Multiple extends true
		? Omit<ComboboxManyProps, 'multiple'>
		: Omit<ComboboxOneProps, 'multiple'>);
	let { multiple, value = $bindable(), ...rest }: Props = $props();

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
