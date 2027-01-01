<script lang="ts" module>
	import type { TriStateMap } from '../filters/triState';
	import type { TriStateSearch } from './TriStateFilter.svelte';

	type Option = { value: string; label: string };

	/** One filter. `name` comes back in `onchange`: a parameter of the address, for example. */
	export type FilterControl =
		| {
				kind: 'tri';
				name: string;
				label: string;
				all: string;
				options: Option[];
				value: TriStateMap;
				search?: TriStateSearch;
		  }
		| { kind: 'select'; name: string; label: string; all: string; options: Option[]; value: string }
		| {
				kind: 'flag';
				name: string;
				label: string;
				/** Left out where nobody counted. */ count?: number;
				on: boolean;
				disabled?: boolean;
		  };

	export type FilterGroup = { id: string; label: string; controls: FilterControl[] };
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { serializeTriState } from '../filters/triState';
	import FilterFlag from './FilterFlag.svelte';
	import Select from './Select.svelte';
	import TriStateFilter, { type TriStateLabels } from './TriStateFilter.svelte';

	// Filters in groups, each group under the question it answers. It stands in a FilterBar or alone.
	// It keeps nothing: values come in, and every change goes out as one name with its text, or
	// `null` when the filter is not set.

	let {
		id,
		label,
		groups,
		onchange,
		triLabels,
		matches,
		children
	}: {
		/** Of the element, for an `aria-controls`. */
		id: string;
		/** Names the whole panel. */
		label: string;
		groups: FilterGroup[];
		onchange: (name: string, value: string | null) => void;
		/** The words of a filter with three states; receives its `all`. */
		triLabels: (all: string) => TriStateLabels;
		/** See TriStateFilter: whether a row fits what was typed in its search. */
		matches?: (query: string, label: string) => boolean;
		/** A last group with controls of its own. */
		children?: Snippet;
	} = $props();
</script>

<section {id} aria-label={label} class="sak-filter-panel">
	{#each groups as group (group.id)}
		<div role="group" aria-labelledby="{id}-{group.id}" class="sak-filter-panel-group">
			<h3 id="{id}-{group.id}">
				{group.label}
			</h3>
			<div class="sak-filter-panel-controls">
				{#each group.controls as control (control.name)}
					{#if control.kind === 'tri'}
						<TriStateFilter
							label={control.label}
							options={control.options}
							value={control.value}
							search={control.search}
							{matches}
							labels={triLabels(control.all)}
							onchange={(next) => onchange(control.name, serializeTriState(next))}
						/>
					{:else if control.kind === 'select'}
						<Select
							label={control.label}
							value={control.value}
							onchange={(e) => onchange(control.name, e.currentTarget.value || null)}
							fieldClass="sak-filter-panel-select"
						>
							<option value="">{control.all}</option>
							{#each control.options as o (o.value)}<option value={o.value}>
									{o.label}
								</option>{/each}
						</Select>
					{:else}
						<FilterFlag
							label={control.label}
							count={control.count}
							on={control.on}
							disabled={control.disabled}
							onclick={() => onchange(control.name, control.on ? null : '1')}
						/>
					{/if}
				{/each}
			</div>
		</div>
	{/each}
	{@render children?.()}
</section>

<style>
	/* In the grid of a FilterBar it takes the whole row. */
	.sak-filter-panel {
		display: grid;
		grid-column: 1 / -1;
		gap: 1.25rem 2rem;
	}

	@media (min-width: 40rem) {
		.sak-filter-panel {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	@media (min-width: 80rem) {
		.sak-filter-panel {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	.sak-filter-panel-group {
		min-width: 0;
	}

	.sak-filter-panel-group h3 {
		margin: 0 0 0.5rem;
		font-size: var(--sak-font-size-xs, 0.75rem);
		font-weight: 600;
		line-height: 1rem;
		color: var(--sak-text-subtle, #64748b);
	}

	.sak-filter-panel-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 0.75rem;
	}

	.sak-filter-panel-controls > :global(.sak-filter-panel-select) {
		min-width: 0;
		max-width: 100%;
	}
</style>
