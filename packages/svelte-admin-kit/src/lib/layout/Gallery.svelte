<script module lang="ts">
	export type GalleryItem = {
		key: string;
		title: string;
		/** The `key` of a category. */
		category: string;
		/** A small line under the title. Default: the name of the category. */
		note?: string;
		/** Searched too. */
		description?: string;
	};
	export type GalleryCategory = { key: string; label: string };
</script>

<script lang="ts" generics="T extends GalleryItem">
	import type { Snippet } from 'svelte';
	import SearchBox from '../controls/SearchBox.svelte';
	import { matchesWords } from '../controls/palette';

	// Choosing one of many by its picture: templates, themes, sample reports.
	// Categories at the side, a search, cards, and room for what belongs to the
	// chosen one.

	let {
		items,
		categories,
		value = $bindable(null),
		picture,
		aside,
		actions,
		allLabel,
		categoriesLabel,
		listLabel,
		searchLabel,
		emptyLabel,
		class: className = ''
	}: {
		items: readonly T[];
		/** In this order. One without items is not shown. */
		categories: readonly GalleryCategory[];
		/** The `key` of the chosen item. */
		value?: string | null;
		picture: Snippet<[item: T]>;
		/** Beside the cards; under them on a narrow screen. */
		aside?: Snippet<[item: T | null]>;
		/** At the end of the search row. */
		actions?: Snippet;
		allLabel: string;
		categoriesLabel: string;
		/** Names the group of cards. */
		listLabel: string;
		searchLabel: string;
		/** Shown when nothing is left. */
		emptyLabel: string;
		class?: string;
	} = $props();

	const uid = $props.id();
	let query = $state('');
	let category = $state<string | null>(null);

	const nameOf = $derived(new Map(categories.map((c) => [c.key, c.label])));
	const found = $derived(
		query.trim()
			? items.filter((i) =>
					matchesWords(query, i.title, i.note, i.description, nameOf.get(i.category))
				)
			: items
	);
	const count = (key: string) => found.filter((i) => i.category === key).length;
	const shown = $derived(category === null ? found : found.filter((i) => i.category === category));
	const tabs = $derived([
		{ key: null, label: allLabel, count: found.length },
		...categories
			.filter((c) => items.some((i) => i.category === c.key))
			.map((c) => ({ ...c, count: count(c.key) }))
	]);
	/** Also when the search hides it: what is chosen stays until another one is. */
	const chosen = $derived(items.find((i) => i.key === value) ?? null);
</script>

<div class={['sak-gallery', { 'has-aside': aside }, className]}>
	<div class="sak-gallery-tabs" role="group" aria-label={categoriesLabel}>
		{#each tabs as tab (tab.key)}
			<button
				type="button"
				aria-pressed={category === tab.key}
				onclick={() => (category = tab.key)}
			>
				<span>{tab.label}</span><span class="sak-gallery-count">{tab.count}</span>
			</button>
		{/each}
	</div>

	<div class="sak-gallery-main">
		<div class="sak-gallery-top">
			<div class="sak-gallery-search"><SearchBox bind:value={query} label={searchLabel} /></div>
			{@render actions?.()}
		</div>
		<!-- Radios: arrows move between the cards, and one is chosen. -->
		<div class="sak-gallery-cards" role="radiogroup" aria-label={listLabel}>
			{#each shown as item (item.key)}
				<label class={{ on: item.key === value }}>
					<input type="radio" name="{uid}-item" value={item.key} bind:group={value} />
					<span class="sak-gallery-picture" aria-hidden="true">{@render picture(item)}</span>
					<span class="sak-gallery-title">{item.title}</span>
					<span class="sak-gallery-note">{item.note ?? nameOf.get(item.category) ?? ''}</span>
				</label>
			{/each}
		</div>
		<p class="sak-gallery-empty" role="status">{shown.length ? '' : emptyLabel}</p>
	</div>

	{#if aside}<div class="sak-gallery-aside">{@render aside(chosen)}</div>{/if}
</div>

<style>
	.sak-gallery {
		display: grid;
		grid-template-columns: 13rem minmax(0, 1fr);
		align-items: start;
		gap: 1.25rem;
		color: var(--sak-foreground, #020617);
		font-size: var(--sak-font-size-md, 0.875rem);
	}

	.has-aside {
		grid-template-columns: 13rem minmax(0, 1fr) 21rem;
	}

	.sak-gallery-tabs {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}

	.sak-gallery-tabs button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sak-gap, 0.5rem);
		min-height: var(--sak-height-md, 2.375rem);
		padding: 0.375rem 0.625rem;
		border: 0;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: start;
		cursor: pointer;
	}

	.sak-gallery-tabs button:hover {
		background: var(--sak-surface-strong, #f1f5f9);
	}

	.sak-gallery-tabs button[aria-pressed='true'] {
		background: var(--sak-selected-bg, #dbeafe);
		color: var(--sak-selected-text, #1e40af);
		font-weight: 600;
	}

	.sak-gallery-count {
		font-size: var(--sak-font-size-xs, 0.75rem);
		font-weight: 400;
		font-variant-numeric: tabular-nums;
	}

	.sak-gallery-main {
		display: flex;
		flex-direction: column;
		gap: 0.875rem;
		min-width: 0;
	}

	.sak-gallery-top {
		display: flex;
		flex-wrap: wrap;
		gap: 0.625rem;
	}

	.sak-gallery-search {
		flex: 1 1 14rem;
	}

	.sak-gallery-cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
		gap: 0.875rem;
	}

	label {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding: 0.5rem;
		border: 1px solid var(--sak-border, #e2e8f0);
		border-radius: var(--sak-radius-lg, 1rem);
		background: var(--sak-surface, #ffffff);
		cursor: pointer;
	}

	label:hover {
		border-color: var(--sak-border-strong, #cbd5e1);
	}

	.on {
		border-color: var(--sak-link-text, #2563eb);
		box-shadow: 0 0 0 1px var(--sak-link-text, #2563eb);
	}

	label:has(input:focus-visible) {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: 2px;
	}

	input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}

	/* The pictures of documents are light in both themes. */
	.sak-gallery-picture {
		display: block;
		height: 6.5rem;
		padding: 0.5rem;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: #ffffff;
		overflow: hidden;
	}

	.sak-gallery-title {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.sak-gallery-note,
	.sak-gallery-empty {
		color: var(--sak-text-muted, #475569);
	}

	.sak-gallery-note {
		font-size: var(--sak-font-size-xs, 0.75rem);
	}

	.sak-gallery-empty {
		margin: 0;
	}

	.sak-gallery-empty:empty {
		display: none;
	}

	@media (max-width: 75rem) {
		.has-aside {
			grid-template-columns: minmax(0, 1fr) 21rem;
		}

		.has-aside .sak-gallery-tabs {
			grid-column: 1 / -1;
			flex-flow: row wrap;
		}
	}

	@media (max-width: 48rem) {
		.sak-gallery,
		.has-aside {
			grid-template-columns: minmax(0, 1fr);
		}

		.sak-gallery-tabs {
			flex-flow: row wrap;
		}

		.sak-gallery-tabs button {
			min-height: var(--sak-height-lg, 2.75rem);
		}

		.sak-gallery-cards {
			grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
		}
	}
</style>
