<script lang="ts">
	import Button from '../controls/Button.svelte';
	import Dialog from './Dialog.svelte';
	import PreviewPdfPages from './PreviewPdfPages.svelte';
	import type { FilePreviewItem, FilePreviewLabels, LoadPdf } from './filePreview';

	// One file of a list, large, with ← and → to the others. It asks nobody for
	// rights and fetches nothing itself: `src` is an address the app may serve.
	//
	// A file never becomes markup of the page. A picture is shown only through
	// <img>, where a script inside an SVG does not run.
	//
	// A PDF needs `loadPdf`: PDF libraries load a worker, fonts and character maps
	// in a way that belongs to the app's own build. Without it a PDF is a file
	// that can be downloaded.

	let {
		items,
		index = $bindable<number | null>(null),
		labels,
		loadPdf
	}: {
		items: FilePreviewItem[];
		/** The file shown; `null` = closed. */
		index?: number | null;
		labels: FilePreviewLabels;
		loadPdf?: LoadPdf;
	} = $props();

	let dialog = $state<HTMLDialogElement>();
	let stage = $state<HTMLElement>();
	let stageWidth = $state(0);
	let stageHeight = $state(0);
	// Kept with the address they are about, so the next file starts afresh.
	let failedSrc = $state<string | null>(null);
	let fullSrc = $state<string | null>(null);
	let picture = $state.raw<{ src: string; width: number; height: number } | null>(null);

	const current = $derived(index === null ? undefined : items[index]);
	const failed = $derived(!!current && failedSrc === current.src);
	const shown = $derived(
		!current || failed || current.kind === 'other' || (current.kind === 'pdf' && !loadPdf)
			? null
			: current.kind
	);
	const full = $derived(shown === 'image' && fullSrc === current?.src);
	const larger = $derived(
		!!picture &&
			picture.src === current?.src &&
			(picture.width > stageWidth || picture.height > stageHeight)
	);

	$effect(() => {
		if (!dialog) return;
		if (current && !dialog.open) dialog.showModal();
		else if (!current && dialog.open) dialog.close();
	});

	function closed() {
		index = null;
		failedSrc = null;
		fullSrc = null;
	}

	function step(by: number) {
		if (index === null || items.length < 2) return;
		index = (index + by + items.length) % items.length;
		fullSrc = null;
		stage?.scrollTo?.(0, 0);
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
			return;
		const at = event.target;
		// There the arrows move in the film, or in a picture at its full size.
		if (at instanceof HTMLVideoElement) return;
		if (full && at instanceof Node && stage?.contains(at)) return;
		event.preventDefault();
		step(event.key === 'ArrowRight' ? 1 : -1);
	}

	function measured(src: string, img: HTMLImageElement) {
		picture = { src, width: img.naturalWidth, height: img.naturalHeight };
	}

	/** Out of the page is not enough: the sound and the download would go on. */
	function stops(video: HTMLVideoElement) {
		return () => {
			video.pause();
			video.removeAttribute('src');
			video.load();
		};
	}
</script>

<svelte:window onkeydown={current ? onkeydown : undefined} />

<Dialog
	bind:dialog
	title={current?.name ?? ''}
	size="lg"
	class="sak-preview"
	closeLabel={labels.close}
	onclose={closed}
>
	{#if current}
		{const src = $derived(current.src)}
		{const name = $derived(current.name)}
		<!-- A scrolled area must be reachable from the keyboard. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div
			bind:this={stage}
			bind:clientWidth={stageWidth}
			bind:clientHeight={stageHeight}
			class={['sak-preview-stage', full && 'sak-preview-full']}
			role={shown === 'pdf' ? 'group' : undefined}
			aria-label={shown === 'pdf' ? name : undefined}
			tabindex={shown === 'pdf' ? 0 : undefined}
		>
			{#key current.key}
				{#if shown === 'image'}
					<button
						type="button"
						class="sak-preview-picture"
						aria-label="{labels.fullSize}: {name}"
						aria-pressed={full}
						disabled={!larger && !full}
						onclick={() => (fullSrc = full ? null : src)}
					>
						<img
							{src}
							alt={name}
							onload={(e) => measured(src, e.currentTarget as HTMLImageElement)}
							onerror={() => (failedSrc = src)}
						/>
					</button>
				{:else if shown === 'video'}
					<!-- What a person has attached has no captions. -->
					<!-- svelte-ignore a11y_media_has_caption -->
					<video
						{src}
						controls
						playsinline
						preload="metadata"
						aria-label={name}
						onerror={() => (failedSrc = src)}
						{@attach stops}
					></video>
				{:else if shown === 'pdf' && loadPdf && stage}
					<PreviewPdfPages
						{src}
						{loadPdf}
						root={stage}
						loadingLabel={labels.loading}
						pageLabel={labels.page}
						onfail={() => (failedSrc = src)}
					/>
				{:else if !shown}
					<div class="sak-preview-note" role="status">
						<p class="sak-preview-name">{name}</p>
						<p>{failed ? labels.failed : labels.unsupported}</p>
					</div>
				{/if}
			{/key}
		</div>
		<div class="sak-preview-bar">
			{#if items.length > 1}
				<Button size="sm" onclick={() => step(-1)}>← {labels.previous}</Button>
				<span class="sak-preview-count" aria-live="polite">
					{(index ?? 0) + 1} / {items.length}
				</span>
				<Button size="sm" onclick={() => step(1)}>{labels.next} →</Button>
			{/if}
			{#if current.downloadHref}
				<a class="sak-preview-download" href={current.downloadHref} download={name}>
					{labels.download}
				</a>
			{/if}
		</div>
	{/if}
</Dialog>

<style>
	/* A fixed height: the arrows stay in one place while the files change. */
	:global(.sak-dialog.sak-preview) {
		width: var(--sak-preview-width, min(96vw, 80rem));
		height: var(--sak-preview-height, 92dvh);
		max-width: none;
		max-height: 100%;
	}

	.sak-preview-stage {
		display: flex;
		min-height: 0;
		flex: 1 1 auto;
		overflow: auto;
		overscroll-behavior: contain;
		background: var(--sak-surface-strong, #f1f5f9);
		padding: 0.75rem;
	}

	.sak-preview-stage:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: -2px;
	}

	.sak-preview-picture {
		display: flex;
		max-width: 100%;
		max-height: 100%;
		margin: auto;
		border: 0;
		background: transparent;
		padding: 0;
		cursor: zoom-in;
	}

	.sak-preview-picture:disabled {
		cursor: default;
	}

	.sak-preview-picture:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: 2px;
	}

	img {
		display: block;
		min-width: 0;
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
	}

	.sak-preview-full .sak-preview-picture,
	.sak-preview-full img {
		max-width: none;
		max-height: none;
	}

	.sak-preview-full .sak-preview-picture {
		flex-shrink: 0;
		cursor: zoom-out;
	}

	video {
		max-width: 100%;
		max-height: 100%;
		margin: auto;
		background: #000000;
	}

	:global(.sak-preview-note) {
		margin: auto;
		text-align: center;
		font-size: var(--sak-font-size-md, 0.875rem);
		color: var(--sak-text-muted, #475569);
	}

	.sak-preview-note p {
		margin: 0.25rem 0;
	}

	.sak-preview-name {
		font-weight: 600;
		overflow-wrap: anywhere;
		color: var(--sak-foreground, #020617);
	}

	.sak-preview-bar {
		display: flex;
		flex-shrink: 0;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		border-top: 1px solid var(--sak-dialog-border, #e2e8f0);
		background: var(--sak-dialog-bar-bg, #f8fafc);
		padding: 0.625rem var(--sak-dialog-pad-x, 1.5rem);
		font-size: var(--sak-font-size-sm, 0.8125rem);
	}

	.sak-preview-bar:empty {
		display: none;
	}

	.sak-preview-count {
		color: var(--sak-text-muted, #475569);
		font-variant-numeric: tabular-nums;
	}

	.sak-preview-download {
		margin-inline-start: auto;
		color: var(--sak-link-text, #2563eb);
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
</style>
