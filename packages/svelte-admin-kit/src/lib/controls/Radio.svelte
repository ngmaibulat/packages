<script lang="ts" generics="T">
	import { getRadioGroup } from './radioGroup';

	// One radio button with its label, laid out like Checkbox: the box, then a
	// label that is itself the hit target, then help under the label.
	//
	// Inside a RadioGroup it takes its name, selection and disabled state from
	// the group. On its own it takes `name` and `bind:group`, the way a native
	// radio does. Either way the arrow keys are the browser's: radios sharing a
	// name already move between themselves, and re-implementing that would only
	// add a second, subtly different keyboard model.

	let {
		value,
		group = $bindable(),
		label,
		help,
		disabled = false,
		name,
		id,
		class: className = '',
		onchange,
		...rest
	}: {
		value: T;
		/** The selected value, for a Radio used without a RadioGroup. */
		group?: T;
		label?: string;
		help?: string;
		disabled?: boolean;
		/** Ignored inside a RadioGroup, which names every radio itself. */
		name?: string;
		id?: string;
		class?: string;
		onchange?: (event: Event) => void;
		[key: string]: unknown;
	} = $props();

	const ctx = getRadioGroup();
	const uid = $props.id();
	const controlId = $derived(id ?? `${uid}-radio`);
	const helpId = $derived(`${uid}-help`);
	const checked = $derived(ctx ? ctx.value === value : group === value);
	const isDisabled = $derived(disabled || (ctx?.disabled ?? false));

	function handleChange(event: Event) {
		if (ctx) ctx.select(value);
		else group = value;
		onchange?.(event);
	}
</script>

<div class="sak-radio-row {className}">
	<input
		id={controlId}
		type="radio"
		class={['sak-radio', ctx?.invalid && 'sak-radio-invalid']}
		name={ctx ? ctx.name : name}
		value={typeof value === 'string' || typeof value === 'number' ? value : undefined}
		{checked}
		disabled={isDisabled}
		required={ctx?.required || undefined}
		aria-describedby={help ? helpId : undefined}
		onchange={handleChange}
		{...rest}
	/>
	{#if label}
		<label class={['sak-radio-label', isDisabled && 'sak-radio-label-disabled']} for={controlId}>
			{label}
		</label>
	{/if}
	{#if help}
		<p class="sak-radio-help" id={helpId}>{help}</p>
	{/if}
</div>

<style>
	/* Checkbox's grid: the help belongs under the label, not under the dot. */
	.sak-radio-row {
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: 0 var(--sak-gap, 0.5rem);
	}

	.sak-radio {
		appearance: none;
		flex: none;
		width: 1rem;
		height: 1rem;
		margin: 0;
		border: 1px solid var(--sak-input-border, #cbd5e1);
		border-radius: 9999px;
		background: var(--sak-input-bg, #ffffff);
		cursor: pointer;
		display: grid;
		place-content: center;
		transition:
			background-color 120ms ease,
			border-color 120ms ease;
	}

	/* The dot, drawn like Checkbox's tick: scaled in, in the on-colour. */
	.sak-radio::before {
		content: '';
		width: 0.4rem;
		height: 0.4rem;
		border-radius: 9999px;
		transform: scale(0);
		background: var(--sak-primary-text, #ffffff);
		transition: transform 100ms ease;
	}

	.sak-radio:checked {
		background: var(--sak-primary-bg, #0f172a);
		border-color: var(--sak-primary-bg, #0f172a);
	}

	.sak-radio:checked::before {
		transform: scale(1);
	}

	.sak-radio-invalid {
		border-color: var(--sak-input-border-invalid, #dc2626);
	}

	.sak-radio:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: var(--sak-focus-ring-offset, 2px);
	}

	.sak-radio:disabled {
		cursor: not-allowed;
		opacity: var(--sak-disabled-opacity, 0.55);
	}

	.sak-radio-label {
		font-size: var(--sak-font-size-md, 0.875rem);
		color: var(--sak-foreground, #020617);
		cursor: pointer;
		overflow-wrap: anywhere;
	}

	.sak-radio-label-disabled {
		cursor: not-allowed;
		opacity: var(--sak-disabled-opacity, 0.55);
	}

	.sak-radio-help {
		grid-column: 2;
		margin: 0.125rem 0 0;
		font-size: var(--sak-font-size-xs, 0.75rem);
		color: var(--sak-text-subtle, #64748b);
		overflow-wrap: anywhere;
	}

	@media (prefers-reduced-motion: reduce) {
		.sak-radio,
		.sak-radio::before {
			transition: none;
		}
	}
</style>
