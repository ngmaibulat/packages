<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../icon/Icon.svelte';
	import Button, { type ButtonShape, type ButtonSize, type ButtonVariant } from './Button.svelte';
	import { copyText } from './copyText';

	// A button that copies, and says for two seconds whether it did. For a menu
	// item, or a page with its own messages, call `copyText` instead.

	let {
		text,
		html,
		label,
		copiedLabel,
		errorLabel,
		icon,
		variant = 'secondary',
		size = 'sm',
		shape,
		disabled = false,
		class: className = '',
		...rest
	}: {
		/** What to copy. A function runs on the click, for text that is costly to build. */
		text: string | (() => string);
		/** The same content with its formatting, copied along. */
		html?: string | (() => string);
		label: string;
		copiedLabel: string;
		errorLabel: string;
		/** Before the text; with `shape`, instead of the copy icon. */
		icon?: Snippet;
		variant?: ButtonVariant;
		size?: ButtonSize;
		/** Draws only an icon; `label` is then its name and tooltip. */
		shape?: ButtonShape;
		disabled?: boolean;
		class?: string;
		[key: string]: unknown;
	} = $props();

	let state = $state<'idle' | 'copied' | 'failed'>('idle');
	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => () => clearTimeout(timer));

	const said = $derived(
		state === 'copied' ? copiedLabel : state === 'failed' ? errorLabel : undefined
	);

	const read = (from: string | (() => string)) => (typeof from === 'function' ? from() : from);

	async function copy() {
		clearTimeout(timer);
		// Emptied first, so that a second copy is announced as well.
		state = 'idle';
		let ok = false;
		try {
			ok = await copyText(read(text), html === undefined ? undefined : read(html));
		} catch {
			// `text` or `html` threw: nothing was copied.
		}
		state = ok ? 'copied' : 'failed';
		timer = setTimeout(() => (state = 'idle'), 2000);
	}
</script>

<Button
	{variant}
	{size}
	{shape}
	{disabled}
	class={className}
	title={shape ? (said ?? label) : undefined}
	ariaLabel={shape ? label : undefined}
	{...rest}
	onclick={copy}
>
	{#if shape}
		{#if state === 'copied'}
			<Icon name="check" size="1rem" />
		{:else if state === 'failed'}
			<Icon name="alertCircle" size="1rem" />
		{:else if icon}
			{@render icon()}
		{:else}
			<Icon name="copy" size="1rem" />
		{/if}
	{:else}
		{@render icon?.()}{said ?? label}
	{/if}
</Button>
<!-- Always in the page: a live region is read when its text changes. -->
<span class="sak-copy-status" role="status">{said ?? ''}</span>

<style>
	.sak-copy-status {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
