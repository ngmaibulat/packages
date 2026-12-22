<script lang="ts">
	import { untrack } from 'svelte';

	// `72 / 80` for a field's label row. Internal: TextInput and Textarea draw it.
	//
	// It is always in the layout and only becomes visible at the threshold, so
	// its appearance moves nothing — a form that moves under the pointer loses
	// the click.
	//
	// The visible text is hidden from screen readers, and the live region speaks
	// at two moments only, the threshold and the limit. Reading a number after
	// every key would talk over the user's own typing.

	let {
		count,
		max,
		from,
		label = (c, m) => `${c} / ${m}`
	}: {
		count: number;
		max: number;
		/** Visible from this many characters. */
		from: number;
		label?: (count: number, max: number) => string;
	} = $props();

	const stage = $derived(count >= max ? 2 : count >= from ? 1 : 0);

	let spoken = $state('');
	// The stage at mount is not news: a form opened on a long value stays silent.
	let previous = untrack(() => stage);

	$effect(() => {
		const now = stage;
		if (now === previous) return;
		spoken = now > previous ? untrack(() => label(count, max)) : '';
		previous = now;
	});
</script>

<span
	class="sak-counter"
	class:sak-counter-off={stage === 0}
	class:sak-counter-full={stage === 2}
	style:min-width="{String(max).length * 2 + 3}ch"
	aria-hidden="true"
>
	{count} / {max}
</span>
<span class="sak-counter-live" role="status" aria-live="polite">{spoken}</span>

<style>
	.sak-counter {
		flex-shrink: 0;
		margin-inline-start: auto;
		font-size: var(--sak-font-size-xs, 0.75rem);
		font-variant-numeric: tabular-nums;
		text-align: end;
		white-space: nowrap;
		color: var(--sak-text-subtle, #64748b);
	}

	.sak-counter-off {
		visibility: hidden;
	}

	/* Weight as well as colour, so the limit is not told by colour alone. */
	.sak-counter-full {
		font-weight: 600;
		color: var(--sak-invalid-text, #b91c1c);
	}

	.sak-counter-live {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
