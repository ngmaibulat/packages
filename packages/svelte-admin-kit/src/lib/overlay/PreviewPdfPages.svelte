<script lang="ts">
	import { onMount } from 'svelte';
	import PreviewPdfPage from './PreviewPdfPage.svelte';
	import type { LoadPdf, PreviewPdf } from './filePreview';

	let {
		src,
		loadPdf,
		root,
		loadingLabel,
		pageLabel,
		onfail
	}: {
		src: string;
		loadPdf: LoadPdf;
		root: HTMLElement;
		loadingLabel: string;
		pageLabel: (page: number, count: number) => string;
		onfail: () => void;
	} = $props();

	let pdf = $state.raw<PreviewPdf | null>(null);
	let sizes = $state<{ width: number; height: number }[]>([]);

	onMount(() => {
		let gone = false;
		let close = () => {};

		async function open() {
			try {
				const opening = loadPdf(src);
				close = opening.close;
				const opened = await opening.ready;
				if (gone) return;
				const first = await opened.pageSize(1);
				if (gone) return;
				// Nearly every file has one size of page; the others are corrected.
				sizes = Array.from({ length: opened.pageCount }, () => first);
				pdf = opened;
				for (let n = 2; n <= opened.pageCount && !gone; n++) {
					const size = await opened.pageSize(n);
					if (size.width !== first.width || size.height !== first.height) sizes[n - 1] = size;
				}
			} catch {
				if (!gone) onfail();
			}
		}

		void open();
		return () => {
			gone = true;
			close();
		};
	});
</script>

{#if pdf}
	<div class="sak-preview-pages">
		{#each sizes, i (i)}
			<PreviewPdfPage
				{pdf}
				{root}
				number={i + 1}
				size={sizes[i]}
				label={pageLabel(i + 1, sizes.length)}
			/>
		{/each}
	</div>
{:else}
	<p class="sak-preview-note" role="status">{loadingLabel}</p>
{/if}

<style>
	.sak-preview-pages {
		width: 100%;
		max-width: 56rem;
		margin: 0 auto auto;
	}
</style>
