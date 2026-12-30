<script module lang="ts">
	export type TabNavItem = {
		href: string;
		label: string;
		active: boolean;
		/** Optional count badge. Zero and null render nothing — an empty tab says
		 *  so by having no badge, not by wearing a "0". */
		count?: number | null;
		title?: string;
	};

	/** One tab of the in-page mode (`mode="tabs"`). */
	export type TabNavTab = {
		key: string;
		label: string;
		count?: number | null;
		title?: string;
		disabled?: boolean;
	};

	/**
	 * The ids that tie a tab to its panel in `mode="tabs"`. The strip gives each
	 * tab `tab` as its id and `panel` as its `aria-controls`; the caller renders
	 * the panel with `id={panel}`, `role="tabpanel"` and `aria-labelledby={tab}`.
	 * Pass the same `prefix` as the strip's `idPrefix`.
	 */
	export function tabIds(prefix: string, key: string): { tab: string; panel: string } {
		return { tab: `${prefix}-tab-${key}`, panel: `${prefix}-panel-${key}` };
	}
</script>

<script lang="ts">
	import '../styles/touch.css';
	// A tab strip made of real links. `ButtonGroup`'s sibling: same visual family
	// and the same `--sak-*` vocabulary, but every segment is an <a>, so
	// middle-click, open-in-new-tab, prefetch and browser history all work — none
	// of which a <button> segmented control can offer.
	//
	// Deliberately NOT role="tablist"/role="tab". Those roles promise
	// aria-controls'd panels living in the same document and roving arrow-key
	// focus between them; a strip whose segments are separate pages has neither,
	// and claiming the roles anyway would describe the widget inaccurately to a
	// screen reader. A labelled <nav> of links with aria-current="page" is what
	// this actually is.
	//
	// `active` is a prop rather than something derived from the URL, so the
	// component never imports a router: only the caller knows its own route
	// shape, and a nested route whose parent path prefixes every sibling needs
	// exact matching rather than a startsWith.
	//
	// `mode="tabs"` is the OTHER widget, for panels that live in this document
	// (a record's Details / History / Comments): a real `role="tablist"` of
	// buttons, with `aria-selected`, `aria-controls`, one tab in the Tab order
	// and the arrow keys moving between them — the ARIA tabs pattern with
	// automatic activation, since showing a panel here costs nothing. The panels
	// are the caller's; `tabIds` gives both sides the same ids. Same look as the
	// links, so a screen can switch from one mode to the other without changing.

	let {
		items = [],
		mode = 'links',
		tabs = [],
		value = $bindable(),
		onselect,
		idPrefix,
		ariaLabel,
		class: className = ''
	}: {
		/** The links, for `mode="links"`. */
		items?: TabNavItem[];
		/** `links` (default): a nav of pages. `tabs`: an in-page tablist. */
		mode?: 'links' | 'tabs';
		/** The tabs, for `mode="tabs"`. */
		tabs?: TabNavTab[];
		/** The selected tab's key, for `mode="tabs"`. */
		value?: string;
		/** Fired with the key of the tab the user selected. */
		onselect?: (key: string) => void;
		/** Prefix for `tabIds`; pass the same one to the panels. */
		idPrefix?: string;
		ariaLabel?: string;
		class?: string;
	} = $props();

	const uid = $props.id();
	const prefix = $derived(idPrefix ?? uid);

	// Exactly one tab is in the Tab order. With nothing selected, or a selected
	// tab that is disabled, that is the first one that can take the focus:
	// otherwise the keyboard could not get into the strip at all.
	const tabStop = $derived(
		(tabs.find((tab) => tab.key === value && !tab.disabled) ?? tabs.find((tab) => !tab.disabled))
			?.key
	);

	function select(key: string) {
		if (key === value) return;
		value = key;
		onselect?.(key);
	}

	function onTabKeydown(event: KeyboardEvent) {
		const enabled = tabs.filter((tab) => !tab.disabled);
		if (enabled.length === 0) return;
		const at = enabled.findIndex((tab) => tab.key === value);
		let next: number;
		switch (event.key) {
			case 'ArrowRight':
				next = at < 0 ? 0 : (at + 1) % enabled.length;
				break;
			case 'ArrowLeft':
				next = at < 0 ? enabled.length - 1 : (at - 1 + enabled.length) % enabled.length;
				break;
			case 'Home':
				next = 0;
				break;
			case 'End':
				next = enabled.length - 1;
				break;
			default:
				return;
		}
		event.preventDefault();
		const key = enabled[next].key;
		select(key);
		// preventScroll: the strip brings the tab into view itself (the effect
		// below), and must not scroll the page to do it.
		document.getElementById(tabIds(prefix, key).tab)?.focus({ preventScroll: true });
	}

	// The strip scrolls (see the CSS note below) but shows no scrollbar: a strip
	// of 9-11 tabs overflows a narrow content width in a wordier locale, and a
	// scrollbar sitting under the tabs reads as page furniture rather than as
	// part of the control. What replaces it is a fade and an arrow on whichever
	// edge has content beyond it — only when there IS something beyond it, so a
	// strip that fits looks untouched.
	//
	// The arrows are for a mouse, which cannot scroll sideways otherwise. A finger
	// drags the strip, and a tab that takes the focus comes into view by itself,
	// so they are neither tab stops nor announced and need no translated name.
	let strip = $state<HTMLElement>();
	let fadeStart = $state(false);
	let fadeEnd = $state(false);

	function measure() {
		const el = strip;
		if (!el) return;
		// 1px of slack: fractional layout widths leave a sub-pixel remainder at
		// either end, which would otherwise pin a fade on permanently.
		const max = el.scrollWidth - el.clientWidth;
		fadeStart = el.scrollLeft > 1;
		fadeEnd = el.scrollLeft < max - 1;
	}

	$effect(() => {
		const el = strip;
		// Reading `items` is what makes this re-run when the item set changes — a
		// locale switch or a permission-gated tab appearing is exactly what changes
		// the strip's width and which tab is active.
		const count = mode === 'tabs' ? tabs.length : items.length;
		// And `value`, so a tab selected by keyboard is scrolled into view too.
		void value;
		if (!el || count === 0) return;

		// With no scrollbar an active tab past the edge would simply be invisible,
		// so bring it into view — but ONLY if it is out of view. Centring it
		// unconditionally would scroll the first tabs off the left of a strip that
		// was showing the active one perfectly well. Assigning `scrollLeft` rather
		// than calling `scrollIntoView`, which would also scroll the PAGE to reach
		// it. `PEEK` clears the arrow and leaves a sliver of the neighbouring tab
		// visible, so the tab that was scrolled to does not look like the end of
		// the strip.
		const PEEK = 64;
		const active = el.querySelector<HTMLElement>('.sak-tab-active');
		if (active) {
			const start = active.offsetLeft;
			const end = start + active.offsetWidth;
			if (start < el.scrollLeft + PEEK) el.scrollLeft = start - PEEK;
			else if (end > el.scrollLeft + el.clientWidth - PEEK)
				el.scrollLeft = end - el.clientWidth + PEEK;
		}
		measure();

		// The strip itself, for a viewport or content-width change; and each tab,
		// because a resize of the CONTENT (a count badge appearing, a font
		// swapping in) changes what overflows without changing the strip's own box.
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		for (const child of Array.from(el.children)) observer.observe(child);
		return () => observer.disconnect();
	});

	/** Three quarters of the width: the last tab in view stays there as a guide. */
	function move(side: 1 | -1) {
		if (!strip) return;
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		strip.scrollBy({
			left: side * strip.clientWidth * 0.75,
			behavior: still ? 'auto' : 'smooth'
		});
	}
</script>

{#snippet arrow(side: 1 | -1)}
	<button
		type="button"
		class={['sak-tabs-arrow', side < 0 ? 'sak-tabs-arrow-start' : 'sak-tabs-arrow-end']}
		tabindex="-1"
		aria-hidden="true"
		onmousedown={(event) => event.preventDefault()}
		onclick={() => move(side)}
	>
		<svg viewBox="0 0 24 24" width="18" height="18">
			<path d={side < 0 ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'} />
		</svg>
	</button>
{/snippet}

<div class={['sak-tabs-box', className]}>
	{#if mode === 'tabs'}
		<div
			bind:this={strip}
			onscroll={measure}
			role="tablist"
			tabindex="-1"
			aria-label={ariaLabel}
			aria-orientation="horizontal"
			class={['sak-tabs', fadeStart && 'sak-tabs-fade-start', fadeEnd && 'sak-tabs-fade-end']}
			onkeydown={onTabKeydown}
		>
			{#each tabs as tab (tab.key)}
				{@const ids = tabIds(prefix, tab.key)}
				{@const selected = tab.key === value}
				<button
					type="button"
					role="tab"
					id={ids.tab}
					aria-controls={ids.panel}
					aria-selected={selected}
					tabindex={tab.key === tabStop ? 0 : -1}
					title={tab.title}
					disabled={tab.disabled}
					class={['sak-tab sak-tab-button', selected && 'sak-tab-active']}
					onclick={() => select(tab.key)}
				>
					{tab.label}
					{#if tab.count}<span class="sak-tab-count">{tab.count}</span>{/if}
				</button>
			{/each}
		</div>
	{:else}
		<nav
			bind:this={strip}
			onscroll={measure}
			class={['sak-tabs', fadeStart && 'sak-tabs-fade-start', fadeEnd && 'sak-tabs-fade-end']}
			aria-label={ariaLabel}
		>
			{#each items as item (item.href)}
				<a
					href={item.href}
					title={item.title}
					class={['sak-tab', item.active && 'sak-tab-active']}
					aria-current={item.active ? 'page' : undefined}
				>
					{item.label}
					{#if item.count}<span class="sak-tab-count">{item.count}</span>{/if}
				</a>
			{/each}
		</nav>
	{/if}
	{#if fadeStart}{@render arrow(-1)}{/if}
	{#if fadeEnd}{@render arrow(1)}{/if}
</div>

<style>
	.sak-tabs-box {
		position: relative;
		min-width: 0;
		/* The separator under the strip, as an INSET SHADOW rather than a
		   border-bottom. A shadow is painted in this element's own padding box,
		   below everything inside, so the active tab's 2px underline overpaints it
		   without the tabs having to pull themselves down onto it.
		   That pull is what this replaces: `margin-bottom: -1px` on .sak-tab made
		   each tab's margin box 1px shorter than its border box, so in an
		   align-items:stretch line every tab overflowed the content box by 1px in
		   the block direction — and since `overflow-x: auto` below forces the
		   other axis from `visible` to a computed `auto`, that 1px grew a phantom
		   VERTICAL scrollbar on the tab strip. Do not reintroduce it. */
		box-shadow: inset 0 -1px 0 var(--sak-border, #e2e8f0);
	}

	.sak-tabs {
		display: flex;
		align-items: stretch;
		gap: 0.25rem;
		/* A narrow viewport scrolls the strip rather than wrapping it: a tab strip
		   on two lines stops reading as one control. */
		overflow-x: auto;
		/* No scrollbar chrome — the `sak-tabs-fade-*` mask below and the arrows are
		   the overflow affordance instead. The strip still scrolls by wheel/trackpad, by
		   dragging on touch, and by tabbing to an off-screen tab. */
		scrollbar-width: none;
	}

	.sak-tabs::-webkit-scrollbar {
		display: none;
	}

	/* A MASK rather than a colour gradient on purpose: the strip sits directly on
	   the page background, which the kit has no token for (`--sak-surface` is the
	   card colour, not this), and a mask needs no colour at all — so it is
	   correct in a light and a dark theme alike. The first 2.5rem are empty: the
	   arrow stands there, with nothing behind it. */
	.sak-tabs-fade-end {
		-webkit-mask-image: linear-gradient(
			to right,
			#000 calc(100% - 4rem),
			transparent calc(100% - 2.5rem)
		);
		mask-image: linear-gradient(to right, #000 calc(100% - 4rem), transparent calc(100% - 2.5rem));
	}

	.sak-tabs-fade-start {
		-webkit-mask-image: linear-gradient(
			to left,
			#000 calc(100% - 4rem),
			transparent calc(100% - 2.5rem)
		);
		mask-image: linear-gradient(to left, #000 calc(100% - 4rem), transparent calc(100% - 2.5rem));
	}

	.sak-tabs-fade-start.sak-tabs-fade-end {
		-webkit-mask-image: linear-gradient(
			to right,
			transparent 2.5rem,
			#000 4rem,
			#000 calc(100% - 4rem),
			transparent calc(100% - 2.5rem)
		);
		mask-image: linear-gradient(
			to right,
			transparent 2.5rem,
			#000 4rem,
			#000 calc(100% - 4rem),
			transparent calc(100% - 2.5rem)
		);
	}

	.sak-tabs-arrow {
		position: absolute;
		inset-block: 0 1px;
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: min(2.25rem, calc(100% - 1px));
		margin: auto 0;
		padding: 0;
		border: 1px solid var(--sak-border-strong, #cbd5e1);
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: var(--sak-secondary-bg, #ffffff);
		color: var(--sak-secondary-text, #0f172a);
		cursor: pointer;
	}

	.sak-tabs-arrow:hover {
		background: var(--sak-secondary-bg-hover, #f1f5f9);
	}

	.sak-tabs-arrow-start {
		left: 0;
	}

	.sak-tabs-arrow-end {
		right: 0;
	}

	.sak-tabs-arrow svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	@media print {
		.sak-tabs-arrow {
			display: none;
		}
	}

	.sak-tab {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		flex: none;
		padding: var(--sak-pad-y-md, 0.5rem) var(--sak-pad-x-md, 1rem);
		/* Sits flush with the strip's bottom edge — the separator is the nav's own
		   inset shadow, which this border paints over when the tab is active. */
		border-bottom: 2px solid transparent;
		border-top-left-radius: var(--sak-radius-sm, 0.5rem);
		border-top-right-radius: var(--sak-radius-sm, 0.5rem);
		color: var(--sak-text-muted, #475569);
		font-family: inherit;
		font-size: var(--sak-font-size-md, 0.875rem);
		font-weight: 600;
		line-height: 1.25;
		white-space: nowrap;
		text-decoration: none;
		transition:
			background-color 120ms ease,
			border-color 120ms ease,
			color 120ms ease;
	}

	/* The in-page tabs are buttons: undo the button chrome, keep the tab's. */
	.sak-tab-button {
		margin: 0;
		border-width: 0 0 2px;
		border-style: solid;
		border-color: transparent;
		background: transparent;
		cursor: pointer;
	}

	.sak-tab-button:disabled {
		cursor: not-allowed;
		opacity: var(--sak-disabled-opacity, 0.55);
	}

	.sak-tab:hover:not(:disabled) {
		background: var(--sak-surface-strong, #f1f5f9);
		color: var(--sak-foreground, #020617);
		text-decoration: none;
	}

	.sak-tab:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		/* Inside, not outside: an offset ring on the bottom edge would be clipped
		   by the strip's own border. */
		outline-offset: -3px;
	}

	.sak-tab-active,
	.sak-tab-active:hover:not(:disabled) {
		color: var(--sak-selected-text, #1e40af);
		border-bottom-color: currentColor;
		background: transparent;
	}

	.sak-tab-count {
		display: inline-flex;
		align-items: center;
		border-radius: 9999px;
		padding: 0.05rem 0.45rem;
		background: var(--sak-surface-strong, #f1f5f9);
		color: var(--sak-text-muted, #475569);
		font-size: var(--sak-font-size-xs, 0.75rem);
		font-weight: 600;
	}

	.sak-tab-active .sak-tab-count {
		background: var(--sak-selected-bg, #dbeafe);
		color: var(--sak-selected-text, #1e40af);
	}

	@media (prefers-reduced-motion: reduce) {
		.sak-tab {
			transition: none;
		}
	}
</style>
