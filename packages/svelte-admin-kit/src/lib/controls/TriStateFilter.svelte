<script lang="ts" module>
	export type TriStateLabels = {
		/** The button while nothing is filtered: "All statuses". */
		all: string;
		/** The button while values are only excluded: "All except {list}". */
		except: string;
		stateDefault: string;
		stateInclude: string;
		stateExclude: string;
		reset: string;
	};
	/** A box over a long list. What is in `pinned` stays in view whatever is typed. */
	export type TriStateSearch = { placeholder: string; noMatches: string; pinned?: string[] };
</script>

<script lang="ts">
	import {
		applyTriState,
		clearTriState,
		describeTriState,
		type TriState,
		type TriStateMap
	} from '../filters/triState';
	import Button from './Button.svelte';
	import CheckboxDropdown from './CheckboxDropdown.svelte';
	import TextInput from './TextInput.svelte';

	// A filter in which every value is Default, Include or Exclude (`../filters/triState.ts` has the
	// rule). It keeps nothing: `value` comes in, and every click goes out through `onchange`, so the
	// state can live in the address of the page.

	let {
		label,
		options,
		value,
		onchange,
		labels,
		search,
		matches = contains
	}: {
		label: string;
		options: { value: string; label: string }[];
		value: TriStateMap;
		onchange: (next: TriStateMap) => void;
		labels: TriStateLabels;
		search?: TriStateSearch;
		/** Whether a row fits what was typed. Without it: every word is somewhere in the label. */
		matches?: (query: string, label: string) => boolean;
	} = $props();

	function contains(query: string, label: string): boolean {
		const text = label.toLocaleLowerCase();
		return query
			.toLocaleLowerCase()
			.split(/\s+/)
			.every((word) => text.includes(word));
	}

	// Only a view of the rows, so it is not in `value`.
	let query = $state('');

	// A value that is set and no longer offered gets a row too, or nobody could clear it.
	const rows = $derived([
		...options,
		...[...value.keys()]
			.filter((v) => !options.some((o) => o.value === v))
			.map((v) => ({ value: v, label: v }))
	]);

	const shownRows = $derived(
		search && query.trim()
			? rows.filter(
					(r) =>
						search.pinned?.includes(r.value) ||
						(value.get(r.value) ?? 'default') !== 'default' ||
						matches(query, r.label)
				)
			: rows
	);

	function labelOf(v: string): string {
		return rows.find((r) => r.value === v)?.label ?? v;
	}

	const summary = $derived.by(() => {
		const d = describeTriState(value);
		if (d.mode === 'all') return labels.all;
		const list = d.values.map(labelOf).join(', ');
		return d.mode === 'only' ? list || '—' : labels.except.replace('{list}', list);
	});
	const active = $derived(describeTriState(value).mode !== 'all');

	const STATES: { state: TriState; glyph: string }[] = [
		{ state: 'default', glyph: '·' },
		{ state: 'include', glyph: '✓' },
		{ state: 'exclude', glyph: '⊘' }
	];

	function stateLabel(state: TriState): string {
		return state === 'include'
			? labels.stateInclude
			: state === 'exclude'
				? labels.stateExclude
				: labels.stateDefault;
	}

	// Include again on an included value takes it back to Default.
	function set(v: string, state: TriState) {
		const current = value.get(v) ?? 'default';
		const next = state === 'include' && current === 'include' ? 'default' : state;
		if (next === current) return;
		onchange(applyTriState(value, v, next));
	}
</script>

<CheckboxDropdown {label} {summary}>
	{#if search}
		<TextInput
			type="search"
			size="sm"
			bind:value={query}
			placeholder={search.placeholder}
			aria-label={search.placeholder}
			autocomplete="off"
			fieldClass="sak-tri-search"
		/>
	{/if}
	<div class="sak-tri-list">
		{#each shownRows as row (row.value)}
			{@const current = value.get(row.value) ?? 'default'}
			<div class="sak-tri-row">
				<span
					class={[
						'sak-tri-name',
						current === 'exclude' && 'sak-tri-name-out',
						current === 'include' && 'sak-tri-name-in'
					]}
				>
					{row.label}
				</span>
				<div role="radiogroup" aria-label={row.label} class="sak-tri-states">
					{#each STATES as s (s.state)}
						<button
							type="button"
							role="radio"
							aria-checked={current === s.state}
							title={stateLabel(s.state)}
							aria-label={stateLabel(s.state)}
							class={['sak-tri-btn', current === s.state && `sak-tri-on-${s.state}`]}
							onclick={() => set(row.value, s.state)}
						>
							{s.glyph}
						</button>
					{/each}
				</div>
			</div>
		{/each}
		{#if search && query.trim() && !shownRows.some((r) => matches(query, r.label))}
			<p class="sak-tri-none">{search.noMatches}</p>
		{/if}
	</div>
	{#if active}
		<div class="sak-tri-reset">
			<Button variant="link" size="sm" onclick={() => onchange(clearTriState(value))}>
				{labels.reset}
			</Button>
		</div>
	{/if}
</CheckboxDropdown>

<style>
	:global(.sak-tri-search) {
		margin-bottom: 0.5rem;
	}

	.sak-tri-list {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		min-width: 16rem;
		max-height: 20rem;
		overflow-y: auto;
	}

	.sak-tri-row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.25rem 0.375rem;
		border-radius: var(--sak-radius-sm, 0.5rem);
		font-size: var(--sak-font-size-md, 0.875rem);
		line-height: 1.25rem;
	}

	.sak-tri-row:hover {
		background: var(--sak-surface-muted, #f8fafc);
	}

	.sak-tri-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sak-tri-name-in {
		font-weight: 600;
	}

	.sak-tri-name-out {
		color: var(--sak-text-subtle, #64748b);
		text-decoration: line-through;
	}

	.sak-tri-states {
		display: flex;
		flex: none;
		overflow: hidden;
		border: 1px solid var(--sak-border, #e2e8f0);
		border-radius: 0.375rem;
	}

	.sak-tri-btn {
		width: 1.75rem;
		height: 1.5rem;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--sak-text-muted, #475569);
		font: inherit;
		font-size: var(--sak-font-size-sm, 0.8125rem);
		line-height: 1;
		cursor: pointer;
	}

	.sak-tri-btn + .sak-tri-btn {
		border-inline-start: 1px solid var(--sak-border-strong, #cbd5e1);
	}

	.sak-tri-btn:hover {
		color: var(--sak-foreground, #020617);
	}

	.sak-tri-btn:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: -2px;
	}

	.sak-tri-on-default {
		background: var(--sak-border-strong, #cbd5e1);
		color: var(--sak-foreground, #020617);
	}

	.sak-tri-on-include,
	.sak-tri-on-include:hover {
		background: #059669;
		color: #fff;
	}

	.sak-tri-on-exclude,
	.sak-tri-on-exclude:hover {
		background: #e11d48;
		color: #fff;
	}

	@media (pointer: coarse) {
		.sak-tri-btn {
			width: max(1.75rem, min(2.5rem, var(--sak-touch-size, 44px)));
			height: max(1.5rem, min(2.25rem, var(--sak-touch-size, 44px)));
		}
	}

	.sak-tri-none {
		margin: 0;
		padding: 0.25rem 0.375rem;
		font-size: var(--sak-font-size-md, 0.875rem);
		color: var(--sak-text-subtle, #64748b);
	}

	.sak-tri-reset {
		margin-top: 0.5rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--sak-border, #e2e8f0);
	}
</style>
