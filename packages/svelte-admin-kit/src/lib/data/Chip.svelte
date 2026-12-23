<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type { BadgeTone } from './Badge.svelte';

	export type ChipTone = BadgeTone;
	export type ChipSize = 'sm' | 'md';

	type ChipBase = {
		/** The chip's text. `children` wins when both are given. */
		label?: string;
		children?: Snippet;
		tone?: ChipTone;
		/** `sm`: the compact entry chip (ChipList). `md`: the bordered read-out chip (ChipSummary). */
		size?: ChipSize;
		/** Monospace data face, for ids, hosts and CIDRs. */
		mono?: boolean;
		disabled?: boolean;
		class?: string;
		/** Anything else (title, style, data-*) lands on the chip's element. */
		[key: string]: unknown;
	};

	/**
	 * A removable chip must name its × button, so `removeLabel` is required
	 * exactly when `onremove` is set: a remove button whose accessible name is
	 * "button" is one a screen-reader user cannot tell apart from the next chip's.
	 */
	export type ChipProps = ChipBase &
		(
			| { onremove?: undefined; removeLabel?: undefined }
			| { onremove: () => void; removeLabel: string }
		);
</script>

<script lang="ts">
	import Icon from '../icon/Icon.svelte';

	// One value shown as a pill, optionally with a × that removes it.
	//
	// The app this kit came from drew chips in five places, each with its own
	// padding, radius and × button, and the kit itself had two more (ChipList's
	// and ChipSummary's) that did not match each other. This is the one they
	// all render through now. The two sizes reproduce those two kit looks
	// exactly, so moving them onto this changed nothing on screen.
	//
	// The colour axis is Badge's tone, on purpose: a chip with a status colour
	// is the same idea as a badge with one, and a second vocabulary of colours
	// would be one more thing for an app to theme twice.

	let {
		label,
		children,
		tone = 'neutral',
		size = 'sm',
		mono = false,
		disabled = false,
		onremove,
		removeLabel,
		class: className = '',
		...rest
	}: ChipProps = $props();
</script>

<span
	{...rest}
	class={[
		`sak-chip sak-chip-${size} sak-chip-tone-${tone}`,
		className,
		mono && 'sak-chip-mono',
		Boolean(onremove) && 'sak-chip-removable'
	]}
>
	<span class="sak-chip-label">
		{#if children}{@render children()}{:else}{label}{/if}
	</span>
	{#if onremove}
		<button
			type="button"
			class="sak-chip-x"
			aria-label={removeLabel}
			{disabled}
			onclick={() => onremove?.()}
		>
			<Icon name="close" size="0.7rem" />
		</button>
	{/if}
</span>

<style>
	.sak-chip {
		display: inline-flex;
		align-items: center;
		max-width: 100%;
		border-radius: var(--sak-radius-pill, 9999px);
		overflow-wrap: anywhere;
	}

	.sak-chip-label {
		min-width: 0;
	}

	/* ChipList's look: borderless, muted ink on the strong surface. */
	.sak-chip-sm {
		gap: 0.15rem;
		padding: 0.15rem 0.65rem;
		background: var(--sak-surface-strong, #f1f5f9);
		font-size: var(--sak-font-size-xs, 0.75rem);
		color: var(--sak-text-muted, #475569);
	}

	.sak-chip-sm.sak-chip-removable {
		padding-inline-end: 0.25rem;
	}

	/* ChipSummary's look: bordered, on the muted surface, in the text's own ink. */
	.sak-chip-md {
		gap: 0.25rem;
		padding: 0.125rem 0.5rem;
		border: 1px solid var(--sak-border, #e2e8f0);
		background: var(--sak-surface-muted, #f8fafc);
		font-size: var(--sak-font-size-sm, 0.8125rem);
	}

	.sak-chip-md.sak-chip-removable {
		padding-inline-end: 0.2rem;
	}

	/* Tones other than neutral read Badge's tokens. A toned `md` chip drops
	   the grey border, which would otherwise fight the fill. */
	.sak-chip-tone-info {
		background: var(--sak-badge-info-bg, #eff6ff);
		color: var(--sak-badge-info-text, #1e40af);
	}
	.sak-chip-tone-success {
		background: var(--sak-badge-success-bg, #f0fdf4);
		color: var(--sak-badge-success-text, #166534);
	}
	.sak-chip-tone-warning {
		background: var(--sak-badge-warning-bg, #fffbeb);
		color: var(--sak-badge-warning-text, #92400e);
	}
	.sak-chip-tone-danger {
		background: var(--sak-badge-danger-bg, #fef2f2);
		color: var(--sak-badge-danger-text, #991b1b);
	}
	.sak-chip-tone-accent {
		background: var(--sak-badge-accent-bg, #eef2ff);
		color: var(--sak-badge-accent-text, #3730a3);
	}
	.sak-chip-tone-idle {
		background: var(--sak-badge-idle-bg, #f8fafc);
		color: var(--sak-badge-idle-text, #64748b);
	}
	.sak-chip-tone-muted {
		background: var(--sak-badge-muted-bg, transparent);
		color: var(--sak-badge-muted-text, #64748b);
		box-shadow: inset 0 0 0 1px var(--sak-badge-muted-border, #cbd5e1);
	}
	.sak-chip-tone-custom {
		background: var(--sak-badge-custom-bg, #f1f5f9);
		color: var(--sak-badge-custom-text, #334155);
		box-shadow: var(--sak-badge-custom-border, none);
	}
	.sak-chip-md:not(.sak-chip-tone-neutral) {
		border-color: transparent;
	}

	.sak-chip-mono {
		font-family: var(--sak-font-mono, ui-monospace, monospace);
		font-variant-numeric: tabular-nums;
	}

	.sak-chip-x {
		position: relative;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 1.15rem;
		height: 1.15rem;
		padding: 0;
		border: 0;
		border-radius: 9999px;
		background: transparent;
		color: var(--sak-text-subtle, #64748b);
		cursor: pointer;
	}

	/* Toned chips: the × takes the chip's own ink, not the neutral grey. */
	.sak-chip:not(.sak-chip-tone-neutral) .sak-chip-x {
		color: inherit;
	}

	/*
	 * The hit area, expanded to about 44px without touching the 18px drawing.
	 *
	 * The chip is a pill sized to its text, so growing the button grows the chip,
	 * and a list of six values stops looking like values and starts looking like
	 * buttons. An overflowing ::after leaves the layout exactly where it was and
	 * moves only what the finger lands on.
	 */
	.sak-chip-x::after {
		content: '';
		position: absolute;
		/* -0.8rem each side takes 1.15rem to 2.75rem. */
		inset: -0.8rem;
	}

	.sak-chip-x:hover:not(:disabled) {
		background: var(--sak-border-strong, #cbd5e1);
		color: var(--sak-foreground, #020617);
	}

	.sak-chip-x:disabled {
		cursor: not-allowed;
		opacity: var(--sak-disabled-opacity, 0.55);
	}

	.sak-chip-x:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: 1px;
	}
</style>
