<script lang="ts">
	import type { Snippet } from 'svelte';
	import './dialog.css';

	// The first section of a DialogBody, kept in view while the rest scrolls —
	// typically the name field of a long form, with its error.
	//
	// It sits INSIDE the body, not between the title bar and the body, so that it
	// can be inside the <form> too: Enter in its field still submits.
	//
	// Put it first, directly in the element that holds all the fields. A sticky
	// element stays only while its parent is in view.

	let {
		class: className = '',
		children
	}: {
		class?: string;
		children: Snippet;
	} = $props();

	let el = $state<HTMLDivElement>();
	let height = $state(0);

	// The body keeps this much free above a field that takes the focus (see
	// dialog.css). Measured, because the height differs per use and grows when
	// an error appears.
	$effect(() => {
		const body = el?.closest<HTMLElement>('.sak-dialog-body');
		if (!body) return;
		body.style.setProperty('--_sak-pinned-height', `${height}px`);
		return () => body.style.removeProperty('--_sak-pinned-height');
	});
</script>

<div bind:this={el} bind:offsetHeight={height} class="sak-dialog-pinned {className}">
	{@render children()}
</div>
