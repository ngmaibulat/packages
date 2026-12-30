<script lang="ts">
	// The place of something that loads for the FIRST time, in its shape, so the page
	// does not jump when it arrives. It appears after 300 ms: a quick answer does not
	// flash. For an action use Spinner; when a list loads again, keep the old rows.

	let {
		kind = 'text',
		rows = 3,
		columns = 4,
		height,
		label,
		class: className = ''
	}: {
		kind?: 'text' | 'table' | 'cards' | 'chart';
		/** Lines, rows of a table, or cards. A chart is one block. */
		rows?: number;
		/** Of a table. */
		columns?: number;
		/** Of a row of a table, a card or the chart, as CSS. */
		height?: string;
		/** Says what loads. Read once by a screen reader. */
		label: string;
		class?: string;
	} = $props();
</script>

<div class={['sak-skel', `sak-skel-${kind}`, className]} style:--h={height} role="status">
	<span class="sak-skel-say">{label}</span>
	{#each { length: kind === 'chart' ? 1 : rows }, row (row)}
		<div class="sak-skel-row" aria-hidden="true">
			{#each { length: kind === 'table' ? columns : 1 }, cell (cell)}
				<span class="sak-skel-block"></span>
			{/each}
		</div>
	{/each}
</div>

<style>
	.sak-skel {
		position: relative;
		display: grid;
		gap: var(--sak-gap, 0.5rem);
		animation: sak-skel-in 1ms 300ms both;
	}

	.sak-skel-say {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}

	.sak-skel-row {
		display: flex;
		align-items: center;
		gap: 1rem;
	}

	.sak-skel-block {
		flex: 1;
		height: 0.75rem;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: var(--sak-surface-strong, #f1f5f9);
		animation: sak-skel-pulse 1.6s ease-in-out infinite;
	}

	.sak-skel-text .sak-skel-row:last-child:not(:nth-child(2)) .sak-skel-block {
		flex: 0 0 60%;
	}

	.sak-skel-table {
		gap: 0;
	}

	.sak-skel-table .sak-skel-row {
		box-sizing: border-box;
		height: var(--h, 2.75rem);
		padding-inline: 0.75rem;
		border-bottom: 1px solid var(--sak-border, #e2e8f0);
	}

	.sak-skel-table .sak-skel-block:first-child {
		flex-grow: 2;
	}

	.sak-skel-cards .sak-skel-block {
		height: var(--h, 5rem);
	}

	.sak-skel-chart .sak-skel-block {
		height: var(--h, 10rem);
	}

	@keyframes sak-skel-in {
		from {
			opacity: 0;
		}
	}

	@keyframes sak-skel-pulse {
		50% {
			opacity: 0.5;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sak-skel-block {
			animation: none;
		}
	}
</style>
