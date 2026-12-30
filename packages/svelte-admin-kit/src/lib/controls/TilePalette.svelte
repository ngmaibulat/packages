<script lang="ts" generics="T extends PaletteItem">
	import type { Snippet } from 'svelte';
	import Icon from '../icon/Icon.svelte';
	import SearchBox from './SearchBox.svelte';
	import { filterGroups, type PaletteGroup, type PaletteItem } from './palette';
	import { moveIn } from './roving';

	// Many small pictures to choose from: shapes, icons, symbols. Groups that
	// fold, a search over all of them, and arrows inside a group.

	let {
		groups,
		tile,
		onselect,
		value,
		searchLabel,
		emptyLabel,
		columns = 6,
		size = 'md',
		folded = $bindable([]),
		class: className = ''
	}: {
		groups: readonly PaletteGroup<T>[];
		/** The picture. Its name comes from the item's `label`. */
		tile: Snippet<[item: T]>;
		/** `keyboard`: Enter or Space, so there is no point where the pointer was. */
		onselect: (item: T, keyboard: boolean) => void;
		/** The `key` of the present item. */
		value?: string;
		searchLabel: string;
		/** Shown when the search finds nothing. */
		emptyLabel: string;
		columns?: number;
		/** `touch` is 44px at least. */
		size?: 'md' | 'touch';
		/** The keys of the folded groups. A search opens all of them. */
		folded?: string[];
		class?: string;
	} = $props();

	const uid = $props.id();
	let query = $state('');
	const shown = $derived(filterGroups(groups, query));
	const isOpen = (key: string) => query.trim() !== '' || !folded.includes(key);

	/** The tile that Tab comes to, per group. */
	let last = $state<Record<string, string>>({});
	function stopOf(group: PaletteGroup<T>): string {
		const has = (key?: string) => group.items.some((i) => i.key === key);
		return has(last[group.key])
			? last[group.key]
			: has(value)
				? value!
				: (group.items[0]?.key ?? '');
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const box = event.currentTarget as HTMLElement;
		const all = [...box.querySelectorAll('button')];
		const next = moveIn(
			event.key,
			all.indexOf(event.target as HTMLButtonElement),
			all.length,
			columns
		);
		if (next === null) return;
		event.preventDefault();
		event.stopPropagation();
		all[next].focus();
	}
</script>

<div class={['sak-palette', size, className]} style:--columns={columns}>
	<SearchBox
		bind:value={query}
		label={searchLabel}
		onenter={() => {
			// Only after a search: Enter in an empty field means nothing.
			const first = query.trim() ? shown[0]?.items[0] : undefined;
			if (first) onselect(first, true);
		}}
	/>
	<div class="sak-palette-groups">
		{#each shown as group (group.key)}
			<section aria-labelledby="{uid}-{group.key}">
				<h3 id="{uid}-{group.key}">
					<button
						type="button"
						class="sak-palette-head"
						aria-expanded={isOpen(group.key)}
						onclick={() =>
							(folded = folded.includes(group.key)
								? folded.filter((k) => k !== group.key)
								: [...folded, group.key])}
					>
						<span class={['sak-palette-arrow', { closed: !isOpen(group.key) }]}>
							<Icon name="chevronDown" size="0.875rem" />
						</span>
						{group.label}
						<span class="sak-palette-count" aria-hidden="true">{group.items.length}</span>
					</button>
				</h3>
				{#if isOpen(group.key)}
					<!-- the tiles take the focus -->
					<!-- svelte-ignore a11y_interactive_supports_focus -->
					<div
						class="sak-palette-tiles"
						role="toolbar"
						aria-labelledby="{uid}-{group.key}"
						{onkeydown}
					>
						{#each group.items as item (item.key)}
							<button
								type="button"
								class="sak-palette-tile"
								aria-label={item.label}
								title={item.label}
								aria-pressed={item.key === value}
								tabindex={item.key === stopOf(group) ? 0 : -1}
								onfocus={() => (last[group.key] = item.key)}
								onclick={(event) => onselect(item, event.detail === 0)}
							>
								{@render tile(item)}
							</button>
						{/each}
					</div>
				{/if}
			</section>
		{/each}
		<p class="sak-palette-empty" role="status">{shown.length ? '' : emptyLabel}</p>
	</div>
</div>

<style>
	.sak-palette {
		--tile: 2.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		min-height: 0;
	}

	.touch {
		--tile: var(--sak-height-lg, 2.75rem);
	}

	.sak-palette-groups {
		display: flex;
		flex-direction: column;
		gap: 0.625rem;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	h3 {
		margin: 0 0 0.25rem;
	}

	.sak-palette-head {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		width: 100%;
		min-height: 1.5rem;
		padding: 0;
		border: 0;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: transparent;
		color: var(--sak-text-muted, #475569);
		font: inherit;
		font-size: var(--sak-font-size-xs, 0.75rem);
		font-weight: 600;
		text-align: start;
		cursor: pointer;
	}

	.sak-palette-arrow {
		display: inline-flex;
	}

	.closed {
		rotate: -90deg;
	}

	.sak-palette-count {
		margin-inline-start: auto;
		font-weight: 400;
		font-variant-numeric: tabular-nums;
	}

	.sak-palette-tiles {
		display: grid;
		grid-template-columns: repeat(var(--columns), minmax(var(--tile), 1fr));
		gap: 0.125rem;
	}

	.sak-palette-tile {
		display: grid;
		place-items: center;
		height: var(--tile);
		padding: 0;
		border: 0;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: transparent;
		color: var(--sak-foreground, #020617);
		cursor: pointer;
	}

	.sak-palette-tile:hover {
		background: var(--sak-surface-strong, #f1f5f9);
	}

	.sak-palette-tile[aria-pressed='true'] {
		background: var(--sak-selected-bg, #dbeafe);
		color: var(--sak-selected-text, #1e40af);
	}

	button:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: -2px;
	}

	.sak-palette-empty {
		margin: 0;
		color: var(--sak-text-muted, #475569);
		font-size: var(--sak-font-size-md, 0.875rem);
	}
</style>
