<script module lang="ts">
	export type Entry = { id: string; text: string };
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import Icon from '../icon/Icon.svelte';
	import Button from './Button.svelte';

	// Many short texts, one after another: notes, ideas, steps. Enter adds the
	// text and the field is ready for the next one. The caller owns the list and
	// changes `entries` in answer.

	let {
		entries,
		label,
		onadd,
		onchange,
		onremove,
		addLabel,
		editLabel,
		removeLabel,
		saveLabel,
		cancelLabel,
		color,
		max,
		maxLength = 2000,
		size = 'md',
		disabled = false,
		class: className = ''
	}: {
		entries: readonly Entry[];
		/** The heading of the list. */
		label: string;
		/** Resolves to `false` when it was not accepted: the text stays in the field. */
		onadd: (text: string) => void | boolean | Promise<void | boolean>;
		onchange: (id: string, text: string) => void;
		onremove: (id: string) => void;
		/** Placeholder and name of the field, and name of the + button. */
		addLabel: string;
		/** Names of the buttons of one entry. They receive its text. */
		editLabel: (text: string) => string;
		removeLabel: (text: string) => string;
		saveLabel: string;
		cancelLabel: string;
		/** A square before the heading, any CSS colour. */
		color?: string;
		/** No more entries than this: then the field is closed. */
		max?: number;
		maxLength?: number;
		/** `touch` is 44px at least. */
		size?: 'md' | 'touch';
		disabled?: boolean;
		class?: string;
	} = $props();

	const uid = $props.id();
	let root = $state<HTMLElement>();
	let field = $state<HTMLInputElement>();
	let text = $state('');
	let sending = $state(false);
	// Two states: the text field may still read its text after the edit has ended.
	let editing = $state<string | null>(null);
	let draft = $state('');
	const full = $derived(max !== undefined && entries.length >= max);

	async function add() {
		const next = text.trim();
		if (!next || sending || full || disabled) return;
		sending = true;
		try {
			// What is typed while it is sent stays.
			if ((await onadd(next)) !== false && text.trim() === next) text = '';
		} finally {
			sending = false;
		}
		field?.focus();
	}

	const focusEntry = (id: string) =>
		root?.querySelector<HTMLElement>(`[data-entry="${CSS.escape(id)}"]`)?.focus();

	async function finish(save: boolean) {
		if (editing === null) return;
		const id = editing;
		const next = draft;
		editing = null;
		const old = entries.find((e) => e.id === id)?.text;
		// An empty text is not a way to delete: there is a button for that.
		if (save && next.trim() && next.trim() !== old) onchange(id, next.trim());
		await tick();
		focusEntry(id);
	}

	async function remove(id: string) {
		const at = entries.findIndex((e) => e.id === id);
		const next = entries[at + 1] ?? entries[at - 1];
		onremove(id);
		await tick();
		// The caller may ask first, and then the entry is still there.
		if (entries.some((e) => e.id === id)) return;
		if (next) focusEntry(next.id);
		else field?.focus();
	}
</script>

<section bind:this={root} class={['sak-entries', size, className]} aria-labelledby="{uid}-label">
	<h3 id="{uid}-label">
		{#if color}<span class="sak-entries-color" style:background={color} aria-hidden="true"
			></span>{/if}
		{label}
		<span class="sak-entries-count">
			{max === undefined ? entries.length : `${entries.length}/${max}`}
		</span>
	</h3>
	{#if !disabled}
		<div class="sak-entries-add">
			<input
				bind:this={field}
				bind:value={text}
				aria-label="{addLabel}: {label}"
				placeholder={addLabel}
				maxlength={maxLength}
				disabled={full}
				enterkeyhint="done"
				onkeydown={(event) => {
					// Enter that ends a word of an input method is not ours.
					if (event.key !== 'Enter' || event.isComposing) return;
					event.preventDefault();
					void add();
				}}
			/>
			<button
				type="button"
				class="sak-entries-plus"
				aria-label="{addLabel}: {label}"
				disabled={full || !text.trim()}
				onclick={add}
			>
				<svg
					width="18"
					height="18"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					aria-hidden="true"
				>
					<path d="M12 5v14M5 12h14" />
				</svg>
			</button>
		</div>
	{/if}
	<ul>
		{#each entries as entry (entry.id)}
			<li>
				{#if editing === entry.id}
					<div class="sak-entries-edit">
						<!-- the person has just asked to change it -->
						<!-- svelte-ignore a11y_autofocus -->
						<textarea
							autofocus
							rows="2"
							aria-label={editLabel(entry.text)}
							maxlength={maxLength}
							bind:value={draft}
							onkeydown={(event) => {
								if (event.isComposing) return;
								if (event.key === 'Escape') {
									event.preventDefault();
									event.stopPropagation();
									void finish(false);
								} else if (event.key === 'Enter' && !event.shiftKey) {
									event.preventDefault();
									void finish(true);
								}
							}}></textarea>
						<div class="sak-entries-actions">
							<Button size="sm" variant="primary" onclick={() => finish(true)}>{saveLabel}</Button>
							<Button size="sm" variant="secondary" onclick={() => finish(false)}>
								{cancelLabel}
							</Button>
						</div>
					</div>
				{:else if disabled}
					<span class="sak-entries-text">{entry.text}</span>
				{:else}
					<button
						type="button"
						class="sak-entries-text"
						data-entry={entry.id}
						aria-label={editLabel(entry.text)}
						onclick={() => {
							draft = entry.text;
							editing = entry.id;
						}}
					>
						{entry.text}
					</button>
					<button
						type="button"
						class="sak-entries-remove"
						aria-label={removeLabel(entry.text)}
						onclick={() => remove(entry.id)}
					>
						<Icon name="trash" size="1.125rem" />
					</button>
				{/if}
			</li>
		{/each}
	</ul>
</section>

<style>
	.sak-entries {
		--cell: var(--sak-height-md, 2.375rem);
		display: flex;
		flex-direction: column;
		gap: var(--sak-gap, 0.5rem);
		color: var(--sak-foreground, #020617);
		font-size: var(--sak-font-size-md, 0.875rem);
	}

	.touch {
		--cell: var(--sak-height-lg, 2.75rem);
	}

	h3 {
		display: flex;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
		margin: 0;
		font-size: inherit;
		font-weight: 600;
	}

	.sak-entries-color {
		flex: none;
		width: 0.75rem;
		height: 0.75rem;
		border-radius: 0.1875rem;
	}

	.sak-entries-count {
		margin-inline-start: auto;
		color: var(--sak-text-muted, #475569);
		font-size: var(--sak-font-size-xs, 0.75rem);
		font-weight: 400;
		font-variant-numeric: tabular-nums;
	}

	.sak-entries-add {
		display: flex;
		gap: 0.375rem;
	}

	input,
	textarea {
		flex: 1;
		width: 100%;
		min-width: 0;
		padding: 0.375rem 0.625rem;
		border: 1px solid var(--sak-input-border, #cbd5e1);
		border-radius: var(--sak-radius-md, 0.75rem);
		background: var(--sak-input-bg, #ffffff);
		color: var(--sak-input-text, #020617);
		font: inherit;
	}

	/* iOS zooms the page into a field with smaller letters. */
	.touch input,
	.touch textarea {
		font-size: 1rem;
	}

	input {
		min-height: var(--cell);
	}

	input::placeholder {
		color: var(--sak-input-placeholder, #94a3b8);
	}

	input:disabled {
		background: var(--sak-input-bg-disabled, #f1f5f9);
	}

	textarea {
		resize: vertical;
	}

	ul {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		align-items: stretch;
		border: 1px solid var(--sak-border, #e2e8f0);
		border-radius: var(--sak-radius-md, 0.75rem);
		background: var(--sak-surface, #ffffff);
	}

	li:has(.sak-entries-edit) {
		border-color: transparent;
		background: transparent;
	}

	.sak-entries-edit {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 0.375rem;
	}

	.sak-entries-actions {
		display: flex;
		gap: 0.375rem;
	}

	.sak-entries-text {
		flex: 1;
		min-width: 0;
		min-height: var(--cell);
		padding: 0.5rem 0.625rem;
		border: 0;
		border-radius: inherit;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: start;
		overflow-wrap: anywhere;
		white-space: pre-line;
	}

	button.sak-entries-text {
		cursor: text;
	}

	.sak-entries-plus,
	.sak-entries-remove {
		display: grid;
		flex: none;
		place-items: center;
		width: var(--cell);
		min-height: var(--cell);
		padding: 0;
		border: 0;
		border-radius: var(--sak-radius-md, 0.75rem);
		background: transparent;
		color: inherit;
		cursor: pointer;
	}

	.sak-entries-plus {
		border: 1px solid var(--sak-secondary-border, #cbd5e1);
		background: var(--sak-secondary-bg, #ffffff);
		color: var(--sak-secondary-text, #0f172a);
	}

	.sak-entries-plus:disabled {
		opacity: var(--sak-disabled-opacity, 0.55);
		cursor: default;
	}

	.sak-entries-text:is(button):hover,
	.sak-entries-remove:hover,
	.sak-entries-plus:hover:not(:disabled) {
		background: var(--sak-surface-strong, #f1f5f9);
	}

	:is(button, input, textarea):focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: 1px;
	}
</style>
