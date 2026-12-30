<script lang="ts">
	import type { Snippet } from 'svelte';
	import Button, {
		type ButtonShape,
		type ButtonSize,
		type ButtonVariant
	} from '../controls/Button.svelte';
	import { floating, type CloseReason } from './floating';

	// A button with a panel of any content, which stays open while it is used. For
	// a list of actions use Menu; for a question the page must wait for, Dialog.
	//
	// The panel is a named group and not a dialog: the page behind stays usable,
	// focus stays on the button, and Tab goes from the button into the panel.

	let {
		open = $bindable(false),
		label,
		ariaLabel,
		trigger,
		variant = 'secondary',
		size = 'md',
		shape,
		disabled = false,
		disabledReason,
		align = 'start',
		width = '16rem',
		class: className = '',
		onclose,
		children,
		...rest
	}: {
		open?: boolean;
		/** The button's text. */
		label: string;
		/** A fuller name for the button and the panel, where the label alone says too little. */
		ariaLabel?: string;
		/** What the button shows instead of `label`. */
		trigger?: Snippet;
		variant?: ButtonVariant;
		size?: ButtonSize;
		shape?: ButtonShape;
		disabled?: boolean;
		/** Why the panel cannot be opened now: see Button. */
		disabledReason?: string;
		align?: 'start' | 'end';
		/** Any CSS length. Never wider than the screen. */
		width?: string;
		/** Lands on the button, as does any other attribute. */
		class?: string;
		/** The user closed it: the button, Escape, a press outside, or tabbing out. */
		onclose?: () => void;
		children: Snippet;
		[key: string]: unknown;
	} = $props();

	const uid = $props.id();
	const panelId = `${uid}-panel`;
	const name = $derived(ariaLabel ?? (trigger ? label : undefined));

	let rootEl = $state<HTMLElement>();
	let panelEl = $state<HTMLElement>();
	const button = () => rootEl?.querySelector<HTMLElement>('button') ?? undefined;

	function close(reason?: CloseReason) {
		if (!open) return;
		open = false;
		if (reason === 'escape') button()?.focus({ preventScroll: true });
		onclose?.();
	}

	$effect(() => {
		if (panelEl) return floating(panelEl, () => ({ anchor: button(), align, onclose: close }));
	});

	function onfocusout(event: FocusEvent) {
		// `null` is the window losing focus, or a press on something unfocusable:
		// neither is tabbing out.
		const next = event.relatedTarget as Node | null;
		if (next && !rootEl?.contains(next)) close();
	}
</script>

<span bind:this={rootEl} class="sak-popover-root" {onfocusout}>
	<Button
		{...rest}
		{variant}
		{size}
		{shape}
		{disabled}
		{disabledReason}
		class={className}
		ariaLabel={name}
		title={name}
		aria-expanded={open}
		aria-controls={open ? panelId : undefined}
		onclick={() => (open ? close() : (open = true))}
	>
		{#if trigger}{@render trigger()}{:else}{label}{/if}
	</Button>
	{#if open}
		<div
			id={panelId}
			bind:this={panelEl}
			class="sak-float sak-popover"
			role="group"
			aria-label={ariaLabel ?? label}
			style:width
		>
			{@render children()}
		</div>
	{/if}
</span>

<style>
	.sak-popover-root {
		display: inline-flex;
		max-width: 100%;
	}

	.sak-popover {
		padding: 0.75rem;
	}
</style>
