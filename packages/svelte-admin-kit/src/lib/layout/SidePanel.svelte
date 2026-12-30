<script lang="ts">
	import type { Snippet } from 'svelte';
	import { dragItem } from '../drag/dragItem';
	import Icon from '../icon/Icon.svelte';
	import Drawer from '../overlay/Drawer.svelte';

	// A panel beside the content of a page: a tree, a list of sections. Its width is
	// changed at the edge, and in a narrow window it is a Drawer.
	//
	// THE FIRST PICTURE COMES FROM THE STYLE, not from the script: the server does not
	// know the width of the window, so it sends the panel, and a media query hides it
	// in a narrow one. The content is never in the page twice.

	let {
		title,
		width = $bindable(),
		defaultWidth = 264,
		min = 180,
		max = 480,
		onresize,
		collapsed = $bindable(false),
		drawerBelow = '48rem',
		drawerOpen = $bindable(false),
		oncollapse,
		hideLabel,
		closeLabel,
		resizeLabel,
		class: className = '',
		children
	}: {
		/** The heading, and the name of the panel. */
		title: string;
		/** In pixels. */
		width?: number;
		/** The width before the first change, and after a double click on the edge. */
		defaultWidth?: number;
		min?: number;
		max?: number;
		/** After a change by a person: the time to store it. */
		onresize?: (width: number) => void;
		/** Hidden in a wide window. */
		collapsed?: boolean;
		/** Below this width of the window the panel is a drawer. A media query cannot read a variable. */
		drawerBelow?: '48rem' | '64rem';
		/** The drawer. Set it to `false` when something in it was chosen. */
		drawerOpen?: boolean;
		/** The button in the heading was used: the time to store it and to move the focus. */
		oncollapse?: () => void;
		hideLabel: string;
		closeLabel: string;
		/** Names the edge. */
		resizeLabel: string;
		class?: string;
		children: Snippet;
	} = $props();

	let narrow = $state(false);
	$effect(() => {
		const query = matchMedia(`(max-width: ${parseFloat(drawerBelow) - 0.01}rem)`);
		const set = () => {
			narrow = query.matches;
			if (!narrow) drawerOpen = false;
		};
		set();
		query.addEventListener('change', set);
		return () => query.removeEventListener('change', set);
	});

	const now = $derived(within(width ?? defaultWidth));
	function within(value: number) {
		return Math.round(Math.min(max, Math.max(min, value)));
	}
	function change(value: number) {
		width = within(value);
		onresize?.(width);
	}

	/** Shows or hides it, whichever form it has now. For a button and a shortcut of the page. */
	export function toggle() {
		if (narrow) drawerOpen = !drawerOpen;
		else {
			collapsed = !collapsed;
			oncollapse?.();
		}
	}

	let start = 0;
	/** Towards the content is wider, also where text runs from right to left. */
	let sign = 1;
	let edgeEl = $state<HTMLElement>();

	function onkeydown(event: KeyboardEvent) {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const rtl = edgeEl && getComputedStyle(edgeEl).direction === 'rtl' ? -1 : 1;
		const step = (event.shiftKey ? 48 : 16) * rtl;
		const to = { ArrowLeft: now - step, ArrowRight: now + step, Home: min, End: max }[event.key];
		if (to === undefined) return;
		event.preventDefault();
		change(to);
	}
</script>

{#if narrow}
	<Drawer bind:open={drawerOpen} {title} {closeLabel}>{@render children()}</Drawer>
{:else if !collapsed}
	<aside
		class={['sak-side', drawerBelow === '64rem' ? 'sak-side-64' : 'sak-side-48', className]}
		style:width="{now}px"
		aria-label={title}
	>
		<div class="sak-side-main">
			<div class="sak-side-head">
				<h2>{title}</h2>
				<button type="button" aria-label={hideLabel} title={hideLabel} onclick={toggle}>
					<Icon name="sidePanel" size="1rem" />
				</button>
			</div>
			<div class="sak-side-body">{@render children()}</div>
		</div>
		<!-- A separator with a value is a control. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<div
			bind:this={edgeEl}
			class="sak-side-edge"
			role="separator"
			aria-orientation="vertical"
			aria-label={resizeLabel}
			aria-valuenow={now}
			aria-valuemin={min}
			aria-valuemax={max}
			tabindex="0"
			{onkeydown}
			ondblclick={() => change(defaultWidth)}
			{@attach dragItem(() => ({
				threshold: 0,
				touch: true,
				scroll: false,
				picture: false,
				cursor: 'col-resize',
				onstart: () => {
					start = now;
					sign = edgeEl && getComputedStyle(edgeEl).direction === 'rtl' ? -1 : 1;
				},
				onmove: ({ dx }) => (width = within(start + dx * sign)),
				ondrop: () => {
					if (now !== start) onresize?.(now);
				},
				oncancel: () => (width = start)
			}))}
		></div>
	</aside>
{/if}

<style>
	.sak-side {
		box-sizing: border-box;
		position: sticky;
		top: var(--sak-side-top, 0.5rem);
		display: flex;
		flex: none;
		height: var(--sak-side-height, calc(100dvh - 1rem));
		border: 1px solid var(--sak-border, #e2e8f0);
		border-radius: var(--sak-radius-md, 0.625rem);
		background: var(--sak-surface, #fff);
	}

	.sak-side-main {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.sak-side-head {
		display: flex;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
		padding: 0.5rem;
		border-bottom: 1px solid var(--sak-border, #e2e8f0);
	}

	.sak-side-head h2 {
		flex: 1;
		margin: 0;
		overflow: hidden;
		font-size: var(--sak-font-size-md, 0.875rem);
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sak-side-head button {
		display: inline-flex;
		padding: 0.25rem;
		border: 0;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: transparent;
		color: var(--sak-text-muted, #475569);
		cursor: pointer;
	}

	.sak-side-head button:hover {
		background: var(--sak-surface-strong, #f1f5f9);
	}

	.sak-side-head button:focus-visible,
	.sak-side-edge:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
	}

	.sak-side-body {
		flex: 1;
		min-height: 0;
		padding: 0.25rem;
		overflow: auto;
	}

	.sak-side-edge {
		position: relative;
		flex: none;
		width: 0.375rem;
		border-radius: 0 var(--sak-radius-md, 0.625rem) var(--sak-radius-md, 0.625rem) 0;
		cursor: col-resize;
		touch-action: none;
	}

	/* Easier to hit than it looks. */
	.sak-side-edge::after {
		position: absolute;
		inset: 0 -0.375rem 0 0;
		content: '';
	}

	.sak-side-edge:hover,
	.sak-side-edge:focus-visible {
		background: var(--sak-border-strong, #cbd5e1);
	}

	@media (max-width: 47.99rem) {
		.sak-side-48 {
			display: none;
		}
	}

	@media (max-width: 63.99rem) {
		.sak-side-64 {
			display: none;
		}
	}
</style>
