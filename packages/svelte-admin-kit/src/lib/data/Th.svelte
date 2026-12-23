<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		align = 'start',
		nowrap = false,
		width,
		scope = 'col',
		class: className = '',
		children,
		...rest
	}: {
		align?: 'start' | 'end' | 'center';
		nowrap?: boolean;
		width?: string;
		scope?: 'col' | 'row';
		class?: string;
		children: Snippet;
		/** Anything else (title, aria-*, data-*) lands on the element. */
		[key: string]: unknown;
	} = $props();
</script>

<th
	{...rest}
	{scope}
	class={[`sak-th sak-cell-${align}`, className, nowrap && 'sak-cell-nowrap']}
	style:width
>
	{@render children()}
</th>

<style>
	.sak-th {
		border-bottom: 1px solid var(--sak-table-border, #e2e8f0);
		padding: var(--sak-table-pad-y, 0.5rem) var(--sak-table-pad-x, 0.75rem);
		vertical-align: bottom;
		font-size: var(--sak-font-size-xs, 0.75rem);
		font-weight: 600;
		color: var(--sak-table-head-text, #64748b);
		/* A tinted header band, for report-style tables. Transparent by default,
		   so a plain table looks exactly as it did. */
		background: var(--sak-table-head-bg, transparent);
	}

	/* The band's outer corners. `0` by default; set together with a head
	   background, since a radius on a transparent band draws nothing. */
	.sak-th:first-child {
		border-start-start-radius: var(--sak-table-head-radius, 0);
		border-end-start-radius: var(--sak-table-head-radius, 0);
	}
	.sak-th:last-child {
		border-start-end-radius: var(--sak-table-head-radius, 0);
		border-end-end-radius: var(--sak-table-head-radius, 0);
	}

	/* `start`/`end` rather than left/right so a right-to-left locale flips with
	   the document instead of against it. */
	.sak-cell-start {
		text-align: start;
	}
	.sak-cell-end {
		text-align: end;
	}
	.sak-cell-center {
		text-align: center;
	}
	.sak-cell-nowrap {
		white-space: nowrap;
	}
</style>
