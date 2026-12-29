<script lang="ts">
	import { onMount } from 'svelte';
	import Button from '../controls/Button.svelte';
	import type { RichtextLabels } from './labels.js';

	// How large a new table is: squares for the usual sizes, two fields for the others. Internal.

	let {
		L,
		oninsert,
		onclose
	}: {
		L: RichtextLabels;
		oninsert: (rows: number, cols: number) => void;
		/** `refocus`: the person has not gone somewhere else. */
		onclose: (refocus: boolean) => void;
	} = $props();

	const [ROWS, COLS] = [6, 8];
	const [MAX_ROWS, MAX_COLS] = [100, 20];
	let rows = $state(3);
	let cols = $state(3);
	let panel: HTMLElement;

	const square = (r: number, c: number) =>
		panel.querySelector<HTMLElement>(`[data-size="${r}x${c}"]`);
	onMount(() => square(3, 3)?.focus());

	function arrow(event: KeyboardEvent, r: number, c: number) {
		const by = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[
			event.key
		];
		if (!by) return;
		event.preventDefault();
		square(
			Math.min(ROWS, Math.max(1, r + by[0]!)),
			Math.min(COLS, Math.max(1, c + by[1]!))
		)?.focus();
	}
	const fits = $derived(
		Number.isInteger(rows) &&
			rows >= 1 &&
			rows <= MAX_ROWS &&
			Number.isInteger(cols) &&
			cols >= 1 &&
			cols <= MAX_COLS
	);
	const insert = () => fits && oninsert(rows, cols);
</script>

<svelte:window
	onpointerdown={(e) => {
		if (!panel.contains(e.target as Node)) onclose(false);
	}}
/>

<div
	class="rt-table-size"
	role="dialog"
	tabindex="-1"
	aria-label={L.tableInsert}
	bind:this={panel}
	onkeydown={(e) => {
		if (e.key !== 'Escape') return;
		// Not the dialog around the editor too.
		e.preventDefault();
		e.stopPropagation();
		onclose(true);
	}}
>
	<div class="rt-table-squares" role="group" aria-label={L.tableInsert}>
		{#each { length: ROWS }, r (r)}
			{#each { length: COLS }, c (c)}
				<button
					type="button"
					data-size="{r + 1}x{c + 1}"
					class={{ on: r < rows && c < cols }}
					tabindex={r + 1 === Math.min(rows, ROWS) && c + 1 === Math.min(cols, COLS) ? 0 : -1}
					aria-label="{r + 1} × {c + 1}"
					onpointerenter={() => ([rows, cols] = [r + 1, c + 1])}
					onfocus={() => ([rows, cols] = [r + 1, c + 1])}
					onkeydown={(e) => arrow(e, r + 1, c + 1)}
					onclick={() => oninsert(r + 1, c + 1)}
				></button>
			{/each}
		{/each}
	</div>
	<div class="rt-table-fields">
		{#each ['rows', 'cols'] as const as which (which)}
			<label>
				{which === 'rows' ? L.tableRows : L.tableColumns}
				<input
					type="number"
					min="1"
					max={which === 'rows' ? MAX_ROWS : MAX_COLS}
					value={which === 'rows' ? rows : cols}
					oninput={(e) => {
						const value = e.currentTarget.valueAsNumber;
						if (which === 'rows') rows = value;
						else cols = value;
					}}
					onkeydown={(e) => {
						if (e.key !== 'Enter') return;
						e.preventDefault();
						insert();
					}}
				/>
			</label>
		{/each}
		<Button size="sm" variant="primary" disabled={!fits} onclick={insert}>
			{L.tableInsertButton}
		</Button>
	</div>
</div>
