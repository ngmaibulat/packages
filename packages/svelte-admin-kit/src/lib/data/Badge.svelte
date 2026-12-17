<script module lang="ts">
	export type BadgeTone =
		'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent' | 'muted' | 'idle' | 'custom';
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	// A small pill labelling a value: a status, a count, a type.
	//
	// The app this came from already had a `.badge` class, and it worked — for
	// the handful of cases someone had defined a modifier for. Everywhere else
	// (twenty-nine sites) the class was applied and then its colour overridden
	// inline, and twenty-three more skipped it entirely and rebuilt the pill.
	// That is what a fixed set of domain modifiers does: the moment you need a
	// colour nobody named, the class stops helping and you reach past it.
	//
	// So the axis here is a generic tone, not a domain meaning. A caller that
	// has domain meanings — a severity, a category — maps them to a tone at the
	// call site and keeps that mapping where the domain lives.
	//
	// `custom` is for the domain scales eight tones cannot carry — a status
	// register with nine states, a category A–D. It reads
	// `--sak-badge-custom-bg/-text/-border`, which the caller sets on a class of
	// its own (passed as `class`) or inline (`style`). So the colours of such a
	// scale live in the app's stylesheet, next to its other theme tokens, and
	// follow its dark mode — rather than in a map of utility classes in a script.

	let {
		tone = 'neutral',
		class: className = '',
		title,
		children,
		...rest
	}: {
		tone?: BadgeTone;
		class?: string;
		title?: string;
		children: Snippet;
		/** Anything else (style, aria-*, data-*) lands on the element. */
		[key: string]: unknown;
	} = $props();
</script>

<span {...rest} class="sak-badge sak-badge-{tone} {className}" {title}>{@render children()}</span>

<style>
	.sak-badge {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		border-radius: var(--sak-radius-pill, 9999px);
		/* A whole `box-shadow` value, so an app can ring every tone in its own ink
		   with `currentColor`. Each tone below reads its own
		   `--sak-badge-{tone}-ring` first, so one tone can be ringed differently
		   (a near-black neutral ink makes a heavy ring) without reaching into
		   this component's classes. `muted` always draws its own edge. */
		box-shadow: var(--sak-badge-ring, none);
		padding: 0.125rem 0.625rem;
		font-size: var(--sak-font-size-xs, 0.75rem);
		font-weight: 600;
		/* A pill inside a table cell must not stretch the row when the label is
		   long; it wraps at the cell edge instead of forcing a wider column. */
		max-width: 100%;
	}

	.sak-badge-neutral {
		background: var(--sak-badge-neutral-bg, #f1f5f9);
		color: var(--sak-badge-neutral-text, #334155);
		box-shadow: var(--sak-badge-neutral-ring, var(--sak-badge-ring, none));
	}

	.sak-badge-muted {
		background: var(--sak-badge-muted-bg, transparent);
		color: var(--sak-badge-muted-text, #64748b);
		box-shadow: var(--sak-badge-muted-ring, inset 0 0 0 1px var(--sak-badge-muted-border, #cbd5e1));
	}

	.sak-badge-info {
		background: var(--sak-badge-info-bg, #eff6ff);
		color: var(--sak-badge-info-text, #1e40af);
		box-shadow: var(--sak-badge-info-ring, var(--sak-badge-ring, none));
	}

	.sak-badge-success {
		background: var(--sak-badge-success-bg, #f0fdf4);
		color: var(--sak-badge-success-text, #166534);
		box-shadow: var(--sak-badge-success-ring, var(--sak-badge-ring, none));
	}

	.sak-badge-warning {
		background: var(--sak-badge-warning-bg, #fffbeb);
		color: var(--sak-badge-warning-text, #92400e);
		box-shadow: var(--sak-badge-warning-ring, var(--sak-badge-ring, none));
	}

	.sak-badge-danger {
		background: var(--sak-badge-danger-bg, #fef2f2);
		color: var(--sak-badge-danger-text, #991b1b);
		box-shadow: var(--sak-badge-danger-ring, var(--sak-badge-ring, none));
	}

	.sak-badge-accent {
		background: var(--sak-badge-accent-bg, #eef2ff);
		color: var(--sak-badge-accent-text, #3730a3);
		box-shadow: var(--sak-badge-accent-ring, var(--sak-badge-ring, none));
	}

	/*
	 * `idle` is the eighth tone and the only one that is not a judgement.
	 *
	 * A status scale needs a state meaning "nothing has happened yet" — queued,
	 * pending, never run — and every other tone answers a question this one is
	 * not answering. Borrowing `neutral` for it was the obvious move and it is
	 * wrong: `neutral` is what an unclassified label uses, so the two become
	 * indistinguishable and a queue of pending rows reads as a queue of
	 * unlabelled ones.
	 */
	.sak-badge-idle {
		background: var(--sak-badge-idle-bg, #f8fafc);
		color: var(--sak-badge-idle-text, #64748b);
		box-shadow: var(--sak-badge-idle-ring, var(--sak-badge-ring, none));
	}

	/* A caller-defined tone; see the note at the top. The border is drawn only
	   when one is set, the way `--sak-badge-ring` is: its default is `none`. */
	.sak-badge-custom {
		background: var(--sak-badge-custom-bg, #f1f5f9);
		color: var(--sak-badge-custom-text, #334155);
		box-shadow: var(--sak-badge-custom-border, none);
	}
</style>
