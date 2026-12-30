<script lang="ts">
	import type { Snippet } from 'svelte';
	import Button from '../controls/Button.svelte';
	import FilterChips, { type FilterChip } from '../data/FilterChips.svelte';
	import Icon from '../icon/Icon.svelte';
	import Sheet from '../overlay/Sheet.svelte';

	// The filters over a list. It only arranges them: it knows no filter and does
	// not touch the address of the page. Fields work at once.
	//
	// Wide: the search, a few filters, and a button that opens the others under the
	// row. On a phone: the search and the button, and all filters in a Sheet.
	// The fields are never in the page twice, and never out of it: in a form that is
	// sent, those that are folded away are sent too.

	export type FilterBarLabels = {
		/** The button. Receives the number of active filters: "Filters: 2". */
		filters: (count: number) => string;
		/** The button of the sheet that closes it, such as "Show 4". */
		show: string;
		reset: string;
		close: string;
		/** Names the ✕ of a chip. */
		remove: (label: string) => string;
		/** Names the chips, such as "Active filters". */
		active?: string;
	};

	let {
		search,
		quick,
		children,
		actions,
		count = 0,
		chips = [],
		onremove,
		onreset,
		result,
		labels,
		open = $bindable(false),
		class: className = ''
	}: {
		/** Always in view. */
		search?: Snippet;
		/** The few that are always in view on a wide screen. */
		quick?: Snippet;
		/** The others, in a grid of equal widths. */
		children?: Snippet;
		/** At the end of the row: a button that is not a filter. */
		actions?: Snippet;
		/** The number of active filters. */
		count?: number;
		chips?: readonly FilterChip[];
		/** Receives the `key` of a chip. */
		onremove?: (key: string) => void;
		onreset?: () => void;
		/** "4 of 26". Read out when it changes. */
		result?: string;
		labels: FilterBarLabels;
		/** The other filters, under the row or in the sheet. */
		open?: boolean;
		class?: string;
	} = $props();

	const uid = $props.id();
	let narrow = $state(false);
	$effect(() => {
		const query = matchMedia('(max-width: 39.99rem)');
		const set = () => {
			if (narrow !== query.matches) open = false;
			narrow = query.matches;
		};
		// Not `open = false` here: a page may start with the filters open.
		narrow = query.matches;
		query.addEventListener('change', set);
		return () => query.removeEventListener('change', set);
	});
</script>

<div class={['sak-fbar', className]}>
	<div class="sak-fbar-row">
		{#if search}<div class="sak-fbar-search">{@render search()}</div>{/if}
		{#if quick && !narrow}<div class="sak-fbar-quick">{@render quick()}</div>{/if}
		{#if children || quick}
			<Button
				class={children ? 'sak-fbar-open' : 'sak-fbar-open sak-fbar-phone'}
				aria-expanded={open}
				aria-controls="{uid}-more"
				aria-haspopup={narrow ? 'dialog' : undefined}
				onclick={() => (open = !open)}
			>
				<Icon name="filter" size="1rem" />{labels.filters(count)}
			</Button>
		{/if}
		{#if actions}<div class="sak-fbar-actions">{@render actions()}</div>{/if}
	</div>
	<div id="{uid}-more" class={['sak-fbar-more', !narrow && !open && 'sak-fbar-folded']}>
		{#if narrow}
			<Sheet bind:open title={labels.filters(count)} closeLabel={labels.close}>
				<div class="sak-fbar-list">
					{@render quick?.()}
					{@render children?.()}
				</div>
				{#snippet footer()}
					<div class="sak-fbar-foot">
						{#if onreset}
							<Button disabled={count === 0} onclick={onreset}>{labels.reset}</Button>
						{/if}
						<Button variant="primary" onclick={() => (open = false)}>{labels.show}</Button>
					</div>
				{/snippet}
			</Sheet>
		{:else if children}
			<div class="sak-fbar-grid">{@render children()}</div>
		{/if}
	</div>
	{#if chips.length || result !== undefined}
		<div class="sak-fbar-state">
			{#if chips.length}
				<FilterChips
					{chips}
					label={labels.active}
					onremove={(key) => onremove?.(key)}
					onreset={() => onreset?.()}
					removeLabel={labels.remove}
					resetLabel={labels.reset}
				/>
			{/if}
			<p class="sak-fbar-result" role="status">{result ?? ''}</p>
		</div>
	{/if}
</div>

<style>
	.sak-fbar {
		display: grid;
		gap: 0.75rem;
		min-width: 0;
	}

	.sak-fbar-row {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--sak-gap, 0.5rem);
	}

	.sak-fbar-search {
		flex: 0 1 18rem;
		min-width: 0;
	}

	.sak-fbar-quick {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--sak-gap, 0.5rem);
		min-width: 0;
	}

	/* A checkbox stands in the middle of the fields beside it, not at their foot. */
	.sak-fbar-quick > :global(.sak-check-row) {
		align-content: center;
		min-height: var(--sak-height-md, 2.375rem);
	}

	.sak-fbar-actions {
		display: flex;
		gap: var(--sak-gap, 0.5rem);
		margin-inline-start: auto;
	}

	.sak-fbar-more:empty,
	.sak-fbar-folded {
		display: none;
	}

	.sak-fbar-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr));
		align-items: start;
		gap: 0.75rem 1rem;
		padding: 1rem;
		border: 1px solid var(--sak-border, #e2e8f0);
		border-radius: var(--sak-radius-md, 0.75rem);
		background: var(--sak-surface, #ffffff);
	}

	/* Two dates need the room of two fields. */
	.sak-fbar-grid > :global(.sak-range) {
		grid-column: span 2;
	}

	.sak-fbar-list {
		display: grid;
		gap: 1rem;
	}

	.sak-fbar-foot {
		display: flex;
		gap: var(--sak-gap, 0.5rem);
	}

	.sak-fbar-foot > :global(*) {
		flex: 1;
	}

	.sak-fbar-state {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--sak-gap, 0.5rem);
	}

	.sak-fbar-result {
		margin: 0;
		font-size: var(--sak-font-size-md, 0.875rem);
		color: var(--sak-text-subtle, #64748b);
	}

	@media (min-width: 40rem) {
		.sak-fbar :global(.sak-fbar-phone) {
			display: none;
		}
	}

	@media (max-width: 39.99rem) {
		/* Also before the script has started. */
		.sak-fbar-quick,
		.sak-fbar-grid {
			display: none;
		}

		/* Wide enough to read what was typed: a button that has no room goes to the next line. */
		.sak-fbar-search {
			flex: 1 1 10rem;
		}

		.sak-fbar-more {
			display: contents;
		}
	}
</style>
