<script lang="ts">
	import Field from './Field.svelte';
	import Button from './Button.svelte';
	import Chip from '../data/Chip.svelte';
	import './inputSurface.css';
	import '../styles/touch.css';

	// Multi-value entry as removable chips.
	//
	// This replaces a comma-separated text box, and the replacement is not
	// cosmetic. "example.com, other.example" in one input gives no feedback about
	// what was parsed, no way to see that a trailing comma produced an empty
	// entry, and no per-value validation — so a mistyped entry is only reported
	// after submitting the whole form. Here each value is committed one at a time
	// and shown back as its own chip.
	//
	// `validate` returns an error string, or '' when the draft is acceptable, and
	// it is for SHAPE ONLY. Whatever the values are eventually sent to is what
	// decides whether they are valid; duplicating its rules here is how a second
	// copy starts drifting from the one that counts.

	let {
		values = $bindable<string[]>([]),
		draft = $bindable(''),
		label,
		help,
		error,
		placeholder,
		addLabel,
		removeLabel,
		duplicateMessage = '',
		mono = false,
		disabled = false,
		validate = () => '',
		class: className = ''
	}: {
		values?: string[];
		/** The uncommitted entry. Exposed so a parent can clear or seed it. */
		draft?: string;
		label?: string;
		help?: string;
		error?: string;
		placeholder?: string;
		addLabel: string;
		/** Accessible name for one chip's remove button. */
		removeLabel: (value: string) => string;
		/** Shown when the draft repeats a value already listed. */
		duplicateMessage?: string;
		mono?: boolean;
		disabled?: boolean;
		/** Shape check on the draft. Returns an error, or '' to accept. */
		validate?: (value: string) => string;
		class?: string;
	} = $props();

	const trimmed = $derived(draft.trim());
	const draftError = $derived(trimmed ? validate(trimmed) : '');
	const duplicate = $derived(Boolean(trimmed) && values.includes(trimmed));
	const canAdd = $derived(Boolean(trimmed) && !draftError && !duplicate && !disabled);

	function add() {
		if (!canAdd) return;
		values = [...values, trimmed];
		draft = '';
	}

	// The control never adds a duplicate, but the caller's own list may hold one,
	// and a repeated key throws. Numbering the repeats keeps each chip's key.
	const chips = $derived.by(() => {
		const seen: Record<string, number> = Object.create(null);
		return values.map((value) => {
			const nth = (seen[value] = (seen[value] ?? 0) + 1);
			return { value, key: `${nth}:${value}` };
		});
	});

	function remove(index: number) {
		values = values.filter((_, i) => i !== index);
	}

	function onkeydown(event: KeyboardEvent) {
		// Enter adds rather than submitting the form around it. Without the
		// preventDefault, typing one value and pressing Enter submits the whole
		// form with that value still sitting uncommitted in the draft box.
		if (event.key === 'Enter') {
			event.preventDefault();
			add();
		}
	}
</script>

<Field
	{label}
	{help}
	error={error || draftError || (duplicate ? duplicateMessage : '')}
	class={className}
>
	{#snippet children({ id, describedBy, invalid })}
		<div class="sak-chips-wrap">
			{#if values.length}
				<ul class="sak-chips">
					{#each chips as { value, key }, index (key)}
						<li>
							<Chip
								label={value}
								{mono}
								{disabled}
								removeLabel={removeLabel(value)}
								onremove={() => remove(index)}
							/>
						</li>
					{/each}
				</ul>
			{/if}
			<div class="sak-chips-entry">
				<input
					{id}
					{placeholder}
					{disabled}
					bind:value={draft}
					{onkeydown}
					aria-describedby={describedBy}
					aria-invalid={invalid ? 'true' : undefined}
					class={['sak-input', mono && 'sak-input-mono']}
					autocomplete="off"
					spellcheck="false"
				/>
				<Button variant="secondary" disabled={!canAdd} onclick={add}>{addLabel}</Button>
			</div>
		</div>
	{/snippet}
</Field>

<style>
	.sak-chips-wrap {
		display: flex;
		flex-direction: column;
		gap: var(--sak-gap, 0.5rem);
		min-width: 0;
	}

	.sak-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* The item only carries the chip; flex keeps the line box from adding
	   height under an inline-flex child. */
	.sak-chips > li {
		display: flex;
	}

	.sak-chips-entry {
		display: flex;
		gap: var(--sak-gap, 0.5rem);
	}

	.sak-chips-entry .sak-input {
		flex: 1 1 auto;
		min-width: 0;
	}
</style>
