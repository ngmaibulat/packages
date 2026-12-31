<script lang="ts">
	import type { Snippet } from 'svelte';
	import ProgressBar from '../feedback/ProgressBar.svelte';
	import Button from './Button.svelte';
	import { formatBytes } from './FileDropzone.svelte';
	import { fileKind, splitFileName, type FileListItem, type FileListState } from './fileList';

	// Files that are being added, or are there already. It uploads nothing and
	// keeps nothing: `items` say how far each file is.
	//
	// Uploading is a long wait with many small steps, so a screen reader is told
	// only the two that matter: a file is ready, or it failed.

	let {
		items,
		label,
		stateLabels,
		removeLabel,
		retryLabel,
		formatSize = formatBytes,
		disabledReason,
		onremove,
		onretry,
		onopen,
		onemptied,
		actions,
		class: className = ''
	}: {
		items: FileListItem[];
		/** Names the list. */
		label: string;
		/** `done` is spoken only; the others are drawn as well. */
		stateLabels: Record<FileListState, string>;
		/** Accessible name of a remove button. Needed with `onremove`. */
		removeLabel?: (name: string) => string;
		/** Needed with `onretry`. */
		retryLabel?: string;
		formatSize?: (bytes: number) => string;
		/** Why files cannot be removed or tried again now. */
		disabledReason?: string;
		/** Without it there is no remove button. */
		onremove?: (item: FileListItem) => void;
		/** Without it a failed file has no "try again". */
		onretry?: (item: FileListItem) => void;
		/**
		 * A plain press on the name of a finished file that has a `href`. A new tab and "copy
		 * link" go on working. A file without a `href` cannot be opened.
		 */
		onopen?: (item: FileListItem) => void;
		/** The last file was removed: move the focus to the control above. */
		onemptied?: () => void;
		/** More at the end of a line, such as a menu. */
		actions?: Snippet<[FileListItem]>;
		class?: string;
	} = $props();

	const lines = $derived(
		items.map((item) => ({ item, name: splitFileName(item.name), kind: fileKind(item.name) }))
	);

	let list = $state<HTMLUListElement>();
	let said = $state('');

	// Neither is drawn: what the last list was, to see what changed.
	let before: Record<string, FileListState> | undefined;
	let removing: { key: string; index: number } | undefined;

	$effect(() => {
		const now: Record<string, FileListState> = Object.create(null);
		const news: string[] = [];
		for (const item of items) {
			now[item.key] = item.state;
			const ended = item.state === 'done' || item.state === 'failed';
			if (!before || !ended || before[item.key] === item.state) continue;
			// A file that was there from the start is no news; neither is one that came finished.
			if (!(item.key in before) && item.state === 'done') continue;
			const why = item.state === 'failed' && item.error ? `. ${item.error}` : '';
			news.push(`${item.name}: ${stateLabels[item.state]}${why}`);
		}
		before = now;
		if (news.length) said = news.join('; ');
	});

	$effect(() => {
		// Read first: an effect that returns before it reads `items` would not run again.
		const keys = items.map((item) => item.key);
		if (!removing || keys.includes(removing.key)) return;
		const { index } = removing;
		removing = undefined;
		// The button went away with its line; whoever moved on meanwhile is left alone.
		if (document.activeElement && document.activeElement !== document.body) return;
		const buttons = list?.querySelectorAll<HTMLElement>('[data-sak-remove] button') ?? [];
		const next = buttons[Math.min(index, buttons.length - 1)];
		if (next) next.focus();
		else onemptied?.();
	});

	function remove(item: FileListItem, index: number) {
		removing = { key: item.key, index };
		onremove?.(item);
	}

	function open(event: MouseEvent, item: FileListItem) {
		if (!onopen || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		onopen(item);
	}
</script>

{#snippet fileName(parts: { head: string; tail: string })}
	<span class="sak-files-head">{parts.head}</span>{#if parts.tail}<span class="sak-files-tail">
			{parts.tail}
		</span>{/if}
{/snippet}

{#if items.length}
	<ul bind:this={list} class={['sak-files', className]} aria-label={label}>
		{#each lines as { item, name, kind }, index (item.key)}
			<li class={['sak-files-item', item.state === 'failed' && 'sak-files-failed']}>
				<span class="sak-files-pic" aria-hidden="true">
					{#if item.thumbnail}
						<img src={item.thumbnail} alt="" loading="lazy" />
					{:else}
						<svg viewBox="0 0 24 24" width="20" height="20">
							{#if kind === 'picture'}
								<path d="M4 4h16v16H4zM4 16l5-5 4 4 2-2 5 5M15.5 8.5h.01" />
							{:else}
								<path d="M14 3H6v18h12V7zM14 3v4h4" />
								{#if kind === 'text'}<path d="M9 12h6M9 15.5h6" />{/if}
								{#if kind === 'table'}<path d="M9 11h6v6H9zM12 11v6M9 14h6" />{/if}
								{#if kind === 'archive'}<path d="M10 5v1.5M10 9v1.5M10 13v3" />{/if}
							{/if}
						</svg>
					{/if}
				</span>
				<div class="sak-files-main">
					{#if item.state === 'done' && item.href}
						<a
							class="sak-files-name sak-files-link"
							href={item.href}
							title={item.name}
							onclick={(e) => open(e, item)}
						>
							{@render fileName(name)}
						</a>
					{:else}
						<span class="sak-files-name" title={item.name}>{@render fileName(name)}</span>
					{/if}
					<span class="sak-files-info">
						{#if item.size !== undefined}<span>{formatSize(item.size)}</span>{/if}
						{#if item.note}<span>{item.note}</span>{/if}
						{#if item.state !== 'done'}
							<span class={item.state === 'failed' ? 'sak-files-error' : undefined}>
								{stateLabels[item.state]}{item.state === 'uploading' && item.percent !== undefined
									? ` ${Math.round(item.percent)}%`
									: ''}{item.state === 'failed' && item.error ? `: ${item.error}` : ''}
							</span>
						{/if}
					</span>
					{#if item.state === 'uploading'}
						<ProgressBar label={item.name} value={item.percent} />
					{/if}
				</div>
				{#if item.state === 'failed' && onretry}
					<Button
						size="xs"
						{disabledReason}
						ariaLabel={`${retryLabel}: ${item.name}`}
						onclick={() => onretry(item)}
					>
						{retryLabel}
					</Button>
				{/if}
				{@render actions?.(item)}
				{#if onremove}
					<span class="sak-files-remove" data-sak-remove>
						<Button
							variant="ghost"
							size="xs"
							shape="square"
							{disabledReason}
							ariaLabel={removeLabel?.(item.name)}
							onclick={() => remove(item, index)}
						>
							<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
								<path d="M6 6l12 12M18 6L6 18" />
							</svg>
						</Button>
					</span>
				{/if}
			</li>
		{/each}
	</ul>
{/if}
<span class="sak-files-say" role="status">{said}</span>

<style>
	.sak-files {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
		margin: 0;
		padding: 0;
		list-style: none;
		min-width: 0;
	}

	.sak-files-item {
		display: flex;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
		min-width: 0;
		padding: 0.375rem 0.5rem;
		border: 1px solid var(--sak-border, #e2e8f0);
		border-radius: var(--sak-radius-md, 0.75rem);
		background: var(--sak-surface, #ffffff);
		font-size: var(--sak-font-size-md, 0.875rem);
		color: var(--sak-foreground, #020617);
	}

	.sak-files-failed {
		border-color: var(--sak-danger-border, #fecaca);
	}

	.sak-files-pic {
		flex: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2.25rem;
		height: 2.25rem;
		overflow: hidden;
		border-radius: 0.375rem;
		background: var(--sak-surface-strong, #f1f5f9);
		color: var(--sak-text-muted, #475569);
	}

	.sak-files-pic img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.75;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.sak-files-main {
		flex: 1 1 auto;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.125rem;
		min-width: 0;
	}

	.sak-files-main > :global(.sak-bar) {
		align-self: stretch;
	}

	/* The first part gives way, the ending never does. */
	.sak-files-name {
		display: flex;
		max-width: 100%;
		min-width: 0;
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		font-weight: 600;
		text-align: start;
		white-space: pre;
	}

	.sak-files-head {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.sak-files-tail {
		flex: none;
	}

	.sak-files-link {
		color: var(--sak-link-text, #2563eb);
		cursor: pointer;
		text-decoration: none;
	}

	.sak-files-link:hover {
		color: var(--sak-link-text-hover, #1d4ed8);
		text-decoration: underline;
	}

	.sak-files-link:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: var(--sak-focus-ring-offset, 2px);
		border-radius: 0.25rem;
	}

	.sak-files-info {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--sak-gap, 0.5rem);
		font-size: var(--sak-font-size-xs, 0.75rem);
		color: var(--sak-text-subtle, #64748b);
	}

	.sak-files-info:empty {
		display: none;
	}

	.sak-files-error {
		color: var(--sak-danger-text, #b91c1c);
	}

	.sak-files-remove {
		flex: none;
	}

	.sak-files-say {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
