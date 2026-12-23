<script lang="ts">
	import { tick } from 'svelte';
	import Button from '../controls/Button.svelte';
	import { pageRange } from './pagination';

	// Which rows are shown, and the way to the ones before and after. At either
	// end the control is disabled rather than removed, so nothing moves.

	let {
		page,
		pageSize,
		total,
		href,
		onpage,
		label,
		rangeLabel,
		previousLabel,
		nextLabel,
		class: className = '',
		...rest
	}: {
		/** Counted from 1. */
		page: number;
		pageSize: number;
		/** How many rows there are on all pages. */
		total: number;
		/** Names the navigation, such as "Log pages". */
		label: string;
		/** Such as "1–50 of 312". Receives 0 and 0 when there are no rows. */
		rangeLabel: (from: number, to: number, total: number) => string;
		previousLabel: string;
		nextLabel: string;
		class?: string;
		[key: string]: unknown;
	} & (
		| {
				/** The address of a page: draws links. */ href: (page: number) => string;
				onpage?: undefined;
		  }
		| { /** Goes to a page: draws buttons. */ onpage: (page: number) => void; href?: undefined }
	) = $props();

	const range = $derived(pageRange(page, pageSize, total));

	let previousEl = $state<HTMLElement>();
	let nextEl = $state<HTMLElement>();

	// The button that reached the end is disabled under the finger that pressed
	// it. The focus goes to the other one instead of being lost.
	let pressed = false;
	$effect(() => {
		const { previous, next } = range;
		if (!pressed) return;
		pressed = false;
		void tick().then(() => {
			const focused = document.activeElement;
			const inside = (el: HTMLElement | undefined) => el?.contains(focused) ?? false;
			if (focused !== document.body && !inside(previousEl) && !inside(nextEl)) return;
			if (next === null && previous !== null && !inside(previousEl)) {
				previousEl?.querySelector<HTMLElement>('button')?.focus();
			} else if (previous === null && next !== null && !inside(nextEl)) {
				nextEl?.querySelector<HTMLElement>('button')?.focus();
			}
		});
	});

	function go(to: number | null) {
		if (to === null || !onpage) return;
		pressed = true;
		onpage(to);
	}
</script>

{#snippet step(to: number | null, text: string)}
	{#if href}
		<Button size="sm" disabled={to === null} href={href(to ?? page)}>{text}</Button>
	{:else}
		<Button size="sm" disabled={to === null} onclick={() => go(to)}>{text}</Button>
	{/if}
{/snippet}

<nav {...rest} class={['sak-pager', className]} aria-label={label}>
	<span class="sak-pager-range">{rangeLabel(range.from, range.to, total)}</span>
	<span class="sak-pager-steps">
		<span bind:this={previousEl}>{@render step(range.previous, previousLabel)}</span>
		<span bind:this={nextEl}>{@render step(range.next, nextLabel)}</span>
	</span>
</nav>

<style>
	.sak-pager {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 0.75rem;
		font-size: var(--sak-font-size-md, 0.875rem);
		color: var(--sak-text-muted, #475569);
	}

	.sak-pager-range {
		font-variant-numeric: tabular-nums;
	}

	.sak-pager-steps {
		display: flex;
		gap: var(--sak-gap, 0.5rem);
	}
</style>
