<script module lang="ts">
	export type RadioOption<T> = { value: T; label: string; help?: string; disabled?: boolean };
</script>

<script lang="ts" generics="T">
	import type { Snippet } from 'svelte';
	import Radio from './Radio.svelte';
	import { setRadioGroup } from './radioGroup';

	// A set of mutually exclusive choices, stacked ONE PER ROW.
	//
	// The single column is CheckboxGroup's rule and it is not a prop here
	// either: options laid side by side make the eye track two axes, and every
	// column's labels are a different length. `<fieldset>`/`<legend>` for the
	// same reasons as there: it is what tells a screen reader the radios belong
	// together, and `disabled` on it cascades to every input inside.
	//
	// Options come either as data (`options`) or as `<Radio>` children, for a
	// row that needs more than a label. Both read the selection through context.

	let {
		value = $bindable(),
		options,
		legend,
		name,
		help,
		error,
		disabled = false,
		required = false,
		onchange,
		class: className = '',
		children
	}: {
		value?: T;
		options?: RadioOption<T>[];
		legend?: string;
		/** Shared by every radio. Defaults to an id unique to this group. */
		name?: string;
		help?: string;
		error?: string;
		disabled?: boolean;
		required?: boolean;
		/** Fired after `value` changes, with the new value. */
		onchange?: (value: T) => void;
		class?: string;
		/** `<Radio>`s, in place of `options`. */
		children?: Snippet;
	} = $props();

	const uid = $props.id();
	const helpId = $derived(`${uid}-help`);
	const errorId = $derived(`${uid}-error`);
	const describedBy = $derived(error ? errorId : help ? helpId : undefined);

	setRadioGroup({
		get name() {
			return name ?? `${uid}-radios`;
		},
		get value() {
			return value;
		},
		get disabled() {
			return disabled;
		},
		get required() {
			return required;
		},
		get invalid() {
			return Boolean(error);
		},
		select(next) {
			value = next as T;
			onchange?.(next as T);
		}
	});
</script>

<!-- role="radiogroup" on the fieldset: it is the role that carries
     aria-required and aria-invalid, which a single radio does not. -->
<fieldset
	class="sak-radio-group {className}"
	role="radiogroup"
	{disabled}
	aria-describedby={describedBy}
	aria-required={required ? 'true' : undefined}
	aria-invalid={error ? 'true' : undefined}
>
	{#if legend}
		<legend class="sak-radio-group-legend">{legend}</legend>
	{/if}

	<!-- The grid lives on this inner element, never on the fieldset: a
	     `display: grid` fieldset pulls its own <legend> into the grid flow. -->
	<div class="sak-radio-group-body">
		{#if options}
			{#each options as option, index (index)}
				<Radio
					value={option.value}
					label={option.label}
					help={option.help}
					disabled={option.disabled}
				/>
			{/each}
		{:else}
			{@render children?.()}
		{/if}
	</div>

	{#if error}
		<p class="sak-radio-group-error" id={errorId} role="alert">{error}</p>
	{:else if help}
		<p class="sak-radio-group-help" id={helpId}>{help}</p>
	{/if}
</fieldset>

<style>
	.sak-radio-group {
		min-inline-size: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.sak-radio-group-legend {
		margin-bottom: var(--sak-gap, 0.5rem);
		padding: 0;
		font-size: var(--sak-font-size-md, 0.875rem);
		font-weight: 600;
		color: var(--sak-text-muted, #475569);
		overflow-wrap: anywhere;
	}

	.sak-radio-group-body {
		display: grid;
		grid-template-columns: 1fr;
		gap: var(--sak-gap, 0.5rem);
	}

	.sak-radio-group-help,
	.sak-radio-group-error {
		margin: var(--sak-gap, 0.5rem) 0 0;
		font-size: var(--sak-font-size-xs, 0.75rem);
		color: var(--sak-text-subtle, #64748b);
		overflow-wrap: anywhere;
	}

	.sak-radio-group-error {
		color: var(--sak-invalid-text, #b91c1c);
	}
</style>
