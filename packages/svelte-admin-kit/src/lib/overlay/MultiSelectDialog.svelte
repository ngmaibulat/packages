<script lang="ts">
	import type { Snippet } from 'svelte';
	import Dialog from './Dialog.svelte';
	import DialogBody from './DialogBody.svelte';
	import DialogFooter from './DialogFooter.svelte';
	import Button from '../controls/Button.svelte';
	import TextInput from '../controls/TextInput.svelte';
	import type { BeforeClose } from './closeGuard';
	import { serverSearch, type SearchItems } from './serverSearch.svelte';
	import Checkbox from '../controls/Checkbox.svelte';
	import {
		addAll,
		defaultFilter,
		selectedItems as inOrder,
		toggleId,
		visibleResults,
		type MultiSelectFilter,
		type MultiSelectItem
	} from './multiSelect';

	// Choose several items from a long list: search on the left, the chosen ones
	// on the right (tabs below `md`). It edits a DRAFT copy of `selected`; only
	// Apply hands the result back, so Cancel, Escape and the backdrop all leave
	// the caller's selection untouched.
	//
	// At most `cap` results are drawn — a directory of a thousand people must
	// not become a thousand checkboxes — with a line asking for a narrower query.
	//
	// Every label is a prop and every action a callback: the kit knows no
	// language and no data source.

	let {
		open = $bindable(false),
		items,
		search,
		selectedItems = [],
		loadingLabel,
		errorLabel,
		retryLabel,
		selected,
		filter = defaultFilter,
		cap = 100,
		title,
		searchLabel,
		searchPlaceholder,
		resultsHeading,
		selectedHeading,
		emptyResults,
		emptySelected,
		moreResults,
		selectAllLabel,
		clearLabel,
		removeLabel,
		applyLabel,
		cancelLabel,
		closeLabel,
		item: itemSnippet,
		selectedItem: selectedSnippet,
		note,
		onapply,
		oncancel,
		onbeforeclose
	}: {
		open?: boolean;
		/** The caller's selection; read when the dialog opens. */
		selected: string[];
		filter?: MultiSelectFilter;
		cap?: number;
		title: string;
		searchLabel: string;
		searchPlaceholder?: string;
		resultsHeading: string;
		/** Receives the draft's size, e.g. `Selected (3)`. */
		selectedHeading: (count: number) => string;
		emptyResults: string;
		emptySelected: string;
		/** Receives how many matches were not drawn. */
		moreResults: (hidden: number) => string;
		/** Shown only when given, and never with `search`: it would choose only the rows on the screen. */
		selectAllLabel?: string;
		clearLabel?: string;
		removeLabel: (label: string) => string;
		applyLabel: string;
		cancelLabel: string;
		closeLabel: string;
		/** A result row's content beside its checkbox (default: label, sublabel, badge). */
		item?: Snippet<[MultiSelectItem]>;
		/** A chosen row's content (default: label and badge). */
		selectedItem?: Snippet<[MultiSelectItem]>;
		/** A line under the search field, e.g. what choosing someone implies. */
		note?: Snippet;
		onapply: (ids: string[]) => void;
		oncancel?: () => void;
		/**
		 * Asked before ✕, Escape or Cancel throws a changed choice away. Not asked
		 * when the choice is the same as at the start.
		 */
		onbeforeclose?: BeforeClose<'close' | 'escape'>;
	} & (
		| {
				items: MultiSelectItem[];
				search?: undefined;
				selectedItems?: undefined;
				loadingLabel?: undefined;
				errorLabel?: undefined;
				retryLabel?: undefined;
		  }
		| {
				/** Finds the items on a server. Called on opening and 250 ms after typing; it must throw when it fails. */
				search: SearchItems;
				/** The items of `selected`, for their names: they may match no search. */
				selectedItems: readonly MultiSelectItem[];
				loadingLabel: string;
				errorLabel: string;
				retryLabel: string;
				items?: undefined;
		  }
	) = $props();

	let draft = $state<string[]>([]);
	let query = $state('');
	let tab = $state<'results' | 'selected'>('results');
	let applied = false;

	// A fresh draft each time the dialog opens.
	let wasOpen = false;
	$effect(() => {
		if (open && !wasOpen) {
			draft = [...selected];
			query = '';
			tab = 'results';
			applied = false;
		}
		wasOpen = open;
	});

	const remote = serverSearch(() => ({ search, active: open, query }));
	/** Chosen here, with the names from a search that is gone. */
	let picked = $state.raw<MultiSelectItem[]>([]);
	const results = $derived(
		items
			? visibleResults(items, query, filter, cap)
			: visibleResults(remote.found, query, () => true, cap)
	);
	const chosen = $derived(inOrder(items ?? [...selectedItems, ...picked, ...remote.found], draft));
	const waiting = $derived(search && remote.status !== 'ready' ? remote.status : null);

	function toggle(item: MultiSelectItem) {
		draft = toggleId(draft, item);
		picked = [...picked.filter((one) => one.id !== item.id), item];
	}
	const draftSet = $derived(new Set(draft));
	const uid = $props.id();

	function apply() {
		applied = true;
		onapply([...draft]);
		open = false;
	}

	const changed = $derived(
		draft.length !== selected.length || selected.some((id) => !draftSet.has(id))
	);
	const mayClose = (reason: 'close' | 'escape') =>
		changed && onbeforeclose ? onbeforeclose(reason) : true;

	let asking = false;
	async function cancel() {
		if (asking) return;
		asking = true;
		try {
			if (await mayClose('close')) open = false;
		} catch {
			// As for ✕: no answer is not a yes.
		} finally {
			asking = false;
		}
	}

	function onclose() {
		// Escape, the backdrop and the ✕ are cancels too.
		if (!applied) oncancel?.();
	}
</script>

<Dialog
	bind:open
	{title}
	{closeLabel}
	size="lg"
	{onclose}
	onbeforeclose={onbeforeclose && mayClose}
>
	<DialogBody>
		<div class="sak-ms-tabs" role="tablist">
			<button
				type="button"
				role="tab"
				class="sak-ms-tab"
				aria-selected={tab === 'results'}
				aria-controls="{uid}-results"
				onclick={() => (tab = 'results')}
			>
				{resultsHeading}
			</button>
			<button
				type="button"
				role="tab"
				class="sak-ms-tab"
				aria-selected={tab === 'selected'}
				aria-controls="{uid}-selected"
				onclick={() => (tab = 'selected')}
			>
				{selectedHeading(draft.length)}
			</button>
		</div>

		<div class="sak-ms-columns">
			<section
				id="{uid}-results"
				class={['sak-ms-panel', tab !== 'results' && 'sak-ms-hidden']}
				aria-label={resultsHeading}
			>
				<TextInput
					type="search"
					label={searchLabel}
					placeholder={searchPlaceholder}
					bind:value={query}
					autocomplete="off"
				/>
				{@render note?.()}
				{#if selectAllLabel && !search && results.shown.length > 0}
					<div class="sak-ms-actions">
						<Button variant="link" size="xs" onclick={() => (draft = addAll(draft, results.shown))}>
							{selectAllLabel}
						</Button>
					</div>
				{/if}
				{#if waiting === 'failed'}
					<p class="sak-ms-empty" role="status">
						{errorLabel}
						<Button variant="link" size="sm" onclick={remote.retry}>{retryLabel}</Button>
					</p>
				{:else if results.shown.length === 0}
					<p class="sak-ms-empty" role="status">{waiting ? loadingLabel : emptyResults}</p>
				{:else}
					<ul
						class={['sak-ms-list', waiting && 'sak-ms-stale']}
						aria-busy={waiting ? 'true' : undefined}
					>
						{#each results.shown as it (it.id)}
							<li>
								<label class={['sak-ms-row', it.disabled && 'sak-ms-row-disabled']}>
									<Checkbox
										checked={draftSet.has(it.id)}
										disabled={it.disabled}
										onchange={() => toggle(it)}
									/>
									<span class="sak-ms-row-body">
										{#if itemSnippet}
											{@render itemSnippet(it)}
										{:else}
											<span class="sak-ms-label">{it.label}</span>
											{#if it.badge}<span class="sak-ms-badge">{it.badge}</span>{/if}
											{#if it.sublabel}<span class="sak-ms-sub">{it.sublabel}</span>{/if}
										{/if}
									</span>
								</label>
							</li>
						{/each}
					</ul>
					{#if results.hidden > 0}
						<p class="sak-ms-more" role="status">{moreResults(results.hidden)}</p>
					{/if}
				{/if}
			</section>

			<section
				id="{uid}-selected"
				class={['sak-ms-panel', tab !== 'selected' && 'sak-ms-hidden']}
				aria-label={selectedHeading(draft.length)}
			>
				<div class="sak-ms-selected-head">
					<h3 class="sak-ms-heading">{selectedHeading(draft.length)}</h3>
					{#if clearLabel && chosen.some((c) => !c.disabled)}
						<Button
							variant="link"
							size="xs"
							onclick={() => (draft = chosen.filter((c) => c.disabled).map((c) => c.id))}
						>
							{clearLabel}
						</Button>
					{/if}
				</div>
				{#if chosen.length === 0}
					<p class="sak-ms-empty">{emptySelected}</p>
				{:else}
					<ul class="sak-ms-list">
						{#each chosen as it (it.id)}
							<li class="sak-ms-chosen">
								<span class="sak-ms-row-body">
									{#if selectedSnippet}
										{@render selectedSnippet(it)}
									{:else}
										<span class="sak-ms-label">{it.label}</span>
										{#if it.badge}<span class="sak-ms-badge">{it.badge}</span>{/if}
									{/if}
								</span>
								{#if !it.disabled}
									<Button
										variant="ghost"
										size="xs"
										shape="square"
										ariaLabel={removeLabel(it.label)}
										onclick={() => (draft = toggleId(draft, it))}
									>
										✕
									</Button>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		</div>
	</DialogBody>
	<DialogFooter>
		<Button variant="secondary" onclick={cancel}>{cancelLabel}</Button>
		<Button variant="primary" onclick={apply}>{applyLabel}</Button>
	</DialogFooter>
</Dialog>

<style>
	.sak-ms-tabs {
		display: flex;
		gap: var(--sak-gap, 0.5rem);
		margin-bottom: 0.75rem;
		border-bottom: 1px solid var(--sak-border, #e2e8f0);
	}
	.sak-ms-tab {
		padding: 0.5rem 0.25rem;
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
		font-size: var(--sak-font-size-md, 0.875rem);
		color: var(--sak-text-muted, #475569);
		background: none;
		cursor: pointer;
	}
	.sak-ms-tab[aria-selected='true'] {
		border-bottom-color: var(--sak-link-text, #2563eb);
		color: var(--sak-foreground, #020617);
		font-weight: 600;
	}
	.sak-ms-columns {
		display: grid;
		gap: 1rem;
	}
	.sak-ms-panel {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
	}
	.sak-ms-hidden {
		display: none;
	}
	@media (min-width: 48rem) {
		.sak-ms-tabs {
			display: none;
		}
		.sak-ms-columns {
			grid-template-columns: 3fr 2fr;
		}
		.sak-ms-hidden {
			display: flex;
		}
		.sak-ms-panel + .sak-ms-panel {
			border-inline-start: 1px solid var(--sak-border, #e2e8f0);
			padding-inline-start: 1rem;
		}
	}
	.sak-ms-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}
	.sak-ms-stale {
		opacity: 0.6;
	}
	.sak-ms-row {
		display: flex;
		align-items: flex-start;
		gap: var(--sak-gap, 0.5rem);
		padding: 0.375rem 0.25rem;
		border-radius: var(--sak-radius-sm, 0.5rem);
		cursor: pointer;
	}
	.sak-ms-row:hover {
		background: var(--sak-surface-muted, #f8fafc);
	}
	.sak-ms-row-disabled {
		cursor: default;
		opacity: 0.7;
	}
	.sak-ms-row-body {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.5rem;
		min-width: 0;
		flex: 1;
		font-size: var(--sak-font-size-md, 0.875rem);
	}
	.sak-ms-label {
		overflow-wrap: anywhere;
	}
	.sak-ms-sub {
		flex-basis: 100%;
		font-size: var(--sak-font-size-xs, 0.75rem);
		color: var(--sak-text-subtle, #64748b);
		overflow-wrap: anywhere;
	}
	.sak-ms-badge {
		font-size: var(--sak-font-size-2xs, 0.6875rem);
		color: var(--sak-text-subtle, #64748b);
		border: 1px solid var(--sak-border, #e2e8f0);
		border-radius: var(--sak-radius-pill, 9999px);
		padding: 0 0.375rem;
	}
	.sak-ms-chosen {
		display: flex;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
		padding: 0.25rem 0.25rem 0.25rem 0.5rem;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: var(--sak-surface-muted, #f8fafc);
	}
	.sak-ms-selected-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sak-gap, 0.5rem);
	}
	.sak-ms-heading {
		margin: 0;
		font-size: var(--sak-font-size-md, 0.875rem);
		font-weight: 600;
	}
	.sak-ms-actions {
		display: flex;
		justify-content: flex-end;
	}
	.sak-ms-empty,
	.sak-ms-more {
		margin: 0;
		font-size: var(--sak-font-size-sm, 0.8125rem);
		color: var(--sak-text-subtle, #64748b);
	}
</style>
