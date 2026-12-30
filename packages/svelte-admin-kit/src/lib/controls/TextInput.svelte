<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import CharCounter from './CharCounter.svelte';
	import Field from './Field.svelte';
	import Icon from '../icon/Icon.svelte';
	import './inputSurface.css';
	import '../styles/touch.css';

	// A labelled text input. `label` is optional so the same component serves
	// both the standard labelled field and the bare input that sits in a filter
	// row or a table cell.
	//
	// WHY NOT `bind:value` INTERNALLY: Svelte refuses a dynamic `type` on an
	// input that uses two-way binding ("'type' attribute must be a static text
	// value"). Since `type` is a prop here, the binding is written out by hand
	// — one-way `value` plus an input handler that assigns back to the
	// $bindable prop. Call sites still write `bind:value` as usual.
	//
	// The number case is the reason this is not a one-liner: `valueAsNumber` is
	// NaN for an empty field and for a half-typed "-", and writing NaN back
	// would wipe what the user is typing. An empty field reports '' and an
	// unparseable one keeps the previous value.
	//
	// `reveal` (password fields only) adds a show/hide toggle inside the box.
	// It is ONE toggle button with a constant name and `aria-pressed`, which is
	// the ARIA pattern for a two-state control — a button whose name flips
	// between "Show" and "Hide" announces a different control every time it is
	// pressed. `hideLabel` becomes its tooltip while the password is visible.
	// Pressing it never takes focus from the input, so the caret stays where
	// the user was typing.

	let {
		value = $bindable(''),
		label,
		help,
		error,
		type = 'text',
		placeholder,
		required = false,
		disabled = false,
		readonly = false,
		autocomplete,
		id,
		name,
		min,
		max,
		step,
		maxlength,
		counter = false,
		counterLabel,
		inputmode,
		mono = false,
		size = 'md',
		reveal = false,
		revealLabel,
		hideLabel,
		class: className = '',
		fieldClass = '',
		oninput,
		onchange,
		onkeydown,
		...rest
	}: {
		value?: string | number;
		label?: string;
		help?: string;
		error?: string;
		type?:
			| 'text'
			| 'email'
			| 'password'
			| 'number'
			| 'date'
			| 'time'
			| 'datetime-local'
			| 'search'
			| 'tel'
			| 'url';
		placeholder?: string;
		required?: boolean;
		disabled?: boolean;
		readonly?: boolean;
		autocomplete?: HTMLInputAttributes['autocomplete'];
		id?: string;
		name?: string;
		min?: string | number;
		max?: string | number;
		step?: string | number;
		maxlength?: number;
		/**
		 * Shows how many characters are used, at the end of the label row: `true`
		 * always, a number from that many characters. Needs `maxlength`.
		 */
		counter?: boolean | number;
		/** What a screen reader hears at the threshold and at the limit. */
		counterLabel?: (count: number, max: number) => string;
		inputmode?: HTMLInputAttributes['inputmode'];
		/**
		 * Render the value in the monospace data face. For values a reader
		 * compares rather than reads — ids, hosts, CIDRs, key prefixes.
		 */
		mono?: boolean;
		/** `sm`: the compact field for dense content — Button's `sm` height. */
		size?: 'sm' | 'md';
		/**
		 * Show/hide toggle inside the field. Only applies to `type="password"`.
		 * The field then fills its wrapper, and `class` moves to that wrapper.
		 */
		reveal?: boolean;
		/** The toggle's accessible name (constant; its pressed state says which way it is). Required with `reveal`. */
		revealLabel?: string;
		/** Tooltip while the password is shown. Defaults to `revealLabel`. */
		hideLabel?: string;
		class?: string;
		fieldClass?: string;
		/**
		 * Typed with its own element, the way Svelte types a native handler — so a
		 * call site can still read `e.currentTarget.value` without a cast.
		 */
		oninput?: (event: Event & { currentTarget: HTMLInputElement }) => void;
		onchange?: (event: Event & { currentTarget: HTMLInputElement }) => void;
		onkeydown?: (event: KeyboardEvent & { currentTarget: HTMLInputElement }) => void;
		[key: string]: unknown;
	} = $props();

	let shown = $state(false);
	const canReveal = $derived(reveal && type === 'password');
	const inputType = $derived(canReveal && shown ? 'text' : type);

	// What was typed into a number field. `value` is a number, so writing it back
	// would rewrite "1.0" as "1" on the way from 1.05 to 1.07, and the next key
	// would land in the wrong place. The text stands for as long as it still
	// means `value`; once the parent sets another number, that one is shown.
	let typed = $state<string | null>(null);
	const text = $derived(
		type === 'number' && typed !== null && typed !== '' && Number(typed) === value ? typed : value
	);

	function handleInput(event: Event) {
		const el = event.currentTarget as HTMLInputElement;
		if (type === 'number') {
			typed = el.value;
			if (el.value === '') value = '';
			else if (!Number.isNaN(el.valueAsNumber)) value = el.valueAsNumber;
		} else {
			value = el.value;
		}
		oninput?.(event as Event & { currentTarget: HTMLInputElement });
	}
</script>

{#snippet charCounter()}
	{#if maxlength !== undefined}
		<CharCounter
			count={String(value ?? '').length}
			max={maxlength}
			from={counter === true ? 0 : Number(counter)}
			label={counterLabel}
		/>
	{/if}
{/snippet}

<Field
	{label}
	{help}
	{error}
	{required}
	{id}
	class={fieldClass}
	labelEnd={counter !== false && maxlength !== undefined ? charCounter : undefined}
>
	{#snippet children({ id: controlId, describedBy, invalid })}
		{#snippet input()}
			<input
				id={controlId}
				type={inputType}
				class={[
					'sak-input',
					canReveal ? '' : className,
					mono && 'sak-input-mono',
					size === 'sm' && 'sak-input-sm',
					canReveal && 'sak-input-revealable'
				]}
				value={text}
				{name}
				{placeholder}
				{required}
				{disabled}
				{readonly}
				{autocomplete}
				{min}
				{max}
				{step}
				{maxlength}
				{inputmode}
				aria-invalid={invalid ? 'true' : undefined}
				aria-describedby={describedBy}
				oninput={handleInput}
				{onchange}
				{onkeydown}
				{...rest}
			/>
		{/snippet}
		{#if canReveal}
			<div class="sak-input-reveal-wrap {className}">
				{@render input()}
				<button
					type="button"
					class={['sak-input-reveal', size === 'sm' && 'sak-input-reveal-sm']}
					aria-label={revealLabel}
					aria-pressed={shown}
					aria-controls={controlId}
					title={shown ? (hideLabel ?? revealLabel) : revealLabel}
					{disabled}
					onpointerdown={(event) => event.preventDefault()}
					onclick={() => (shown = !shown)}
				>
					<Icon name={shown ? 'eyeOff' : 'eye'} size="1rem" />
				</button>
			</div>
		{:else}
			{@render input()}
		{/if}
	{/snippet}
</Field>

<style>
	/* The toggle sits inside the input's box: the wrapper is the positioning
	   context, the input fills it, and reserves the toggle's room on its end
	   side. With `reveal` the caller's `class` lands on this wrapper rather
	   than on the input, so a width class still sizes the field and the toggle
	   stays at the field's own edge. */
	.sak-input-reveal-wrap {
		position: relative;
		display: grid;
	}

	.sak-input-reveal-wrap .sak-input-revealable {
		padding-inline-end: 2.5rem;
	}

	.sak-input-reveal {
		position: absolute;
		inset-block: 0;
		inset-inline-end: 0.25rem;
		margin-block: auto;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2rem;
		height: 2rem;
		padding: 0;
		border: 0;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: transparent;
		color: var(--sak-text-subtle, #64748b);
		cursor: pointer;
	}

	.sak-input-reveal-sm {
		width: 1.6rem;
		height: 1.6rem;
	}

	.sak-input-reveal:hover:not(:disabled) {
		color: var(--sak-input-text, #020617);
		background: var(--sak-surface-strong, #f1f5f9);
	}

	.sak-input-reveal:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: -2px;
	}

	.sak-input-reveal:disabled {
		cursor: not-allowed;
		opacity: var(--sak-disabled-opacity, 0.55);
	}
</style>
