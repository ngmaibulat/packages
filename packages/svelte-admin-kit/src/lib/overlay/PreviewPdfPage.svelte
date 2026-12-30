<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { PreviewPdf } from './filePreview';

	// One page. The box has the page's proportions before anything is drawn, so
	// nothing moves; the canvas is drawn only near the screen and emptied when it
	// leaves, or a long file would hold every page in memory.

	let {
		pdf,
		number,
		size,
		root,
		label
	}: {
		pdf: PreviewPdf;
		number: number;
		size: { width: number; height: number };
		root: HTMLElement;
		label: string;
	} = $props();

	let box = $state<HTMLElement>();
	let canvas = $state<HTMLCanvasElement>();
	let width = $state(0);
	let near = $state(false);
	let drawnWidth = 0;
	let task: { cancel: () => void } | null = null;
	// One at a time: a PDF library refuses two drawings on one canvas.
	let queue: Promise<void> = Promise.resolve();
	let gone = false;

	async function draw(w: number) {
		if (gone || !near || w !== width || !canvas || w === drawnWidth) return;
		try {
			const drawing = pdf.draw(number, canvas, w);
			task = drawing;
			await drawing.done;
			drawnWidth = w;
		} catch {
			// Cancelled, or a page that cannot be drawn: it stays white.
		} finally {
			task = null;
		}
	}

	function clear() {
		task?.cancel();
		queue = queue.then(() => {
			if (near || !canvas) return;
			canvas.width = 0;
			canvas.height = 0;
			drawnWidth = 0;
		});
	}

	$effect(() => {
		const w = width;
		if (!near) {
			untrack(clear);
			return;
		}
		if (w === 0) return;
		// The wait turns a resize of the window into one drawing.
		const timer = setTimeout(
			() => {
				if (drawnWidth !== w) task?.cancel();
				queue = queue.then(() => draw(w));
			},
			drawnWidth === 0 ? 0 : 150
		);
		return () => clearTimeout(timer);
	});

	onMount(() => {
		const seen = new IntersectionObserver(
			(entries) => (near = entries[entries.length - 1].isIntersecting),
			{ root, rootMargin: '600px 0px' }
		);
		seen.observe(box!);
		return () => {
			gone = true;
			task?.cancel();
			seen.disconnect();
		};
	});
</script>

<div
	bind:this={box}
	bind:clientWidth={width}
	class="sak-preview-page"
	style:aspect-ratio="{size.width} / {size.height}"
>
	<canvas bind:this={canvas} aria-label={label}></canvas>
</div>
<p class="sak-preview-page-number" aria-hidden="true">{label}</p>

<style>
	.sak-preview-page {
		position: relative;
		/* Paper: white in a dark theme too. */
		background: #ffffff;
		box-shadow: 0 1px 3px rgb(15 23 42 / 0.25);
	}

	canvas {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}

	.sak-preview-page-number {
		margin: 0.25rem 0 0.75rem;
		text-align: center;
		font-size: var(--sak-font-size-xs, 0.75rem);
		color: var(--sak-text-muted, #475569);
	}
</style>
