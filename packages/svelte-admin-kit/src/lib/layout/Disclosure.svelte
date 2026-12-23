<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../icon/Icon.svelte';

	// A titled part of a page that folds. A native <details>, so that the
	// browser's own search finds folded text and it works without JavaScript.
	// It draws no box; put it in a Card for one.

	let {
		open = $bindable(false),
		title,
		hint,
		size = 'md',
		ontoggle,
		class: className = '',
		children,
		...rest
	}: {
		open?: boolean;
		title: string;
		/** A word on what is inside, readable while it is folded: a count, a date. */
		hint?: string;
		/** `lg` for the title of a page's main section. */
		size?: 'md' | 'lg';
		/** After the reader folded or unfolded it. */
		ontoggle?: (open: boolean) => void;
		class?: string;
		children: Snippet;
		[key: string]: unknown;
	} = $props();

	// The browser sends this event for a change of `open` from outside as well,
	// and once for a <details> that starts out open. Those are not news.
	function onToggle(event: Event) {
		const now = (event.currentTarget as HTMLDetailsElement).open;
		if (now === open) return;
		open = now;
		ontoggle?.(now);
	}
</script>

<details {...rest} {open} class={['sak-disclosure', className]} ontoggle={onToggle}>
	<summary class={['sak-disclosure-summary', size === 'lg' && 'sak-disclosure-lg']}>
		<span class="sak-disclosure-mark" aria-hidden="true">
			<Icon name="chevronDown" size="1em" />
		</span>
		<span class="sak-disclosure-title">{title}</span>
		{#if hint}<span class="sak-disclosure-hint">{hint}</span>{/if}
	</summary>
	<div class="sak-disclosure-body">{@render children()}</div>
</details>

<style>
	.sak-disclosure-summary {
		display: flex;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
		border-radius: var(--sak-radius-sm, 0.5rem);
		list-style: none;
		font-size: var(--sak-font-size-md, 0.875rem);
		font-weight: 600;
		color: var(--sak-foreground, #020617);
		cursor: pointer;
		user-select: none;
	}

	.sak-disclosure-lg {
		font-size: var(--sak-font-size-lg, 1rem);
	}

	/* Safari draws its own marker without this. */
	.sak-disclosure-summary::-webkit-details-marker {
		display: none;
	}

	.sak-disclosure-summary:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: var(--sak-focus-ring-offset, 2px);
	}

	.sak-disclosure-mark {
		display: inline-flex;
		flex: none;
		transform: rotate(-90deg);
		transition: transform 0.15s;
	}

	.sak-disclosure-mark:dir(rtl) {
		transform: rotate(90deg);
	}

	.sak-disclosure[open] > .sak-disclosure-summary .sak-disclosure-mark {
		transform: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.sak-disclosure-mark {
			transition: none;
		}
	}

	.sak-disclosure-title {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.sak-disclosure-hint {
		font-size: var(--sak-font-size-xs, 0.75rem);
		font-weight: 400;
		color: var(--sak-text-subtle, #64748b);
	}

	.sak-disclosure-body {
		margin-top: 0.75rem;
	}
</style>
