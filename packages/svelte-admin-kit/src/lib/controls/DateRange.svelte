<script lang="ts">
	import Button from './Button.svelte';
	import { rangeState, type DateRangePreset } from './dateRange';
	import './inputSurface.css';
	import '../styles/touch.css';

	// Two date fields that answer one question. Each side may be empty. Values are
	// `YYYY-MM-DD`, without a time and a zone: whoever knows the zone works out `presets`.

	let {
		label,
		hideLabel = false,
		from = '',
		to = '',
		onchange,
		fromLabel,
		toLabel,
		orderError,
		error,
		presets = [],
		presetsLabel,
		min,
		max,
		fromName,
		toName,
		size = 'md',
		disabled = false,
		class: className = ''
	}: {
		/** Names the pair, such as "Meeting date". */
		label: string;
		/** Draw no heading: only a screen reader hears `label`. */
		hideLabel?: boolean;
		from?: string;
		to?: string;
		/** After a change that makes sense. Not called while the end is before the start. */
		onchange?: (from: string, to: string) => void;
		fromLabel: string;
		toLabel: string;
		/** Shown when the end is before the start. */
		orderError: string;
		error?: string;
		presets?: readonly DateRangePreset[];
		/** Names the group of presets. Default: `label`. */
		presetsLabel?: string;
		min?: string;
		max?: string;
		/** For a form that is sent. */
		fromName?: string;
		toName?: string;
		size?: 'sm' | 'md';
		disabled?: boolean;
		class?: string;
	} = $props();

	const uid = $props.id();
	// What the fields show: also what was not reported.
	let start = $derived(from);
	let end = $derived(to);
	const shownError = $derived(error || (rangeState(start, end) === 'order' ? orderError : ''));

	function set(a: string, b: string) {
		start = a;
		end = b;
		if (rangeState(a, b) === 'ok' && (a !== from || b !== to)) onchange?.(a, b);
	}
</script>

{#snippet day(side: 'from' | 'to')}
	<label class="sak-range-side">
		<span>{side === 'from' ? fromLabel : toLabel}</span>
		<input
			type="date"
			class={['sak-input', size === 'sm' && 'sak-input-sm']}
			name={side === 'from' ? fromName : toName}
			value={side === 'from' ? start : end}
			{min}
			{max}
			{disabled}
			aria-invalid={shownError ? 'true' : undefined}
			aria-describedby={shownError ? `${uid}-error` : undefined}
			onchange={(event) => {
				const value = event.currentTarget.value;
				if (side === 'from') set(value, end);
				else set(start, value);
			}}
		/>
	</label>
{/snippet}

<fieldset class={['sak-range', className]} {disabled}>
	<legend class={hideLabel ? 'sak-range-say' : undefined}>{label}</legend>
	<div class="sak-range-pair">{@render day('from')}{@render day('to')}</div>
	{#if presets.length}
		<div class="sak-range-presets" role="group" aria-label={presetsLabel ?? label}>
			{#each presets as preset (preset.label)}
				<Button
					size="xs"
					appearance="toggle"
					ariaPressed={preset.from === start && preset.to === end}
					{disabled}
					onclick={() => set(preset.from, preset.to)}
				>
					{preset.label}
				</Button>
			{/each}
		</div>
	{/if}
	{#if shownError}<p class="sak-range-error" id="{uid}-error" role="alert">{shownError}</p>{/if}
</fieldset>

<style>
	.sak-range {
		position: relative;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.sak-range legend {
		margin-bottom: 0.25rem;
		padding: 0;
		font-size: var(--sak-font-size-md, 0.875rem);
		font-weight: 600;
		color: var(--sak-text-muted, #475569);
	}

	.sak-range .sak-range-say {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}

	.sak-range-pair {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sak-gap, 0.5rem);
	}

	.sak-range-side {
		display: flex;
		flex: 1 1 11.5rem;
		align-items: center;
		gap: 0.375rem;
		min-width: 0;
		font-size: var(--sak-font-size-sm, 0.8125rem);
		color: var(--sak-text-muted, #475569);
	}

	.sak-range-side span {
		min-width: 1.5rem;
	}

	.sak-range-side input {
		flex: 1;
		min-width: 0;
	}

	.sak-range-presets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		margin-top: 0.375rem;
	}

	.sak-range-error {
		margin: 0.25rem 0 0;
		font-size: var(--sak-font-size-sm, 0.8125rem);
		color: var(--sak-danger-text, #b91c1c);
	}
</style>
