<script lang="ts">
	import { floating } from './floating';

	// Why a button cannot be used, beside that button. Internal: `disabledReason` draws it.
	//
	// The words are always in the page, out of sight, so that a screen reader says them with the
	// name of the button. The visible copy comes after 300 ms under the mouse, at once on focus and
	// on a tap, and goes with Escape.

	let { anchor, text }: { anchor: HTMLElement | undefined; text: string } = $props();

	const id = $props.id();
	let shown = $state(false);
	let tip = $state<HTMLElement>();

	$effect(() => {
		const el = anchor;
		if (!el) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const stop = () => clearTimeout(timer);
		const show = () => {
			stop();
			shown = true;
		};
		const hide = () => {
			stop();
			shown = false;
		};
		const enter = (event: PointerEvent) => {
			if (event.pointerType === 'touch') return;
			stop();
			timer = setTimeout(show, 300);
		};
		const leave = (event: PointerEvent) => {
			if (event.pointerType !== 'touch') hide();
		};

		const others = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
		el.setAttribute('aria-describedby', [...others, id].join(' '));
		el.addEventListener('pointerenter', enter);
		el.addEventListener('pointerleave', leave);
		el.addEventListener('focus', show);
		el.addEventListener('blur', hide);
		el.addEventListener('click', show);
		return () => {
			stop();
			if (others.length > 0) el.setAttribute('aria-describedby', others.join(' '));
			else el.removeAttribute('aria-describedby');
			el.removeEventListener('pointerenter', enter);
			el.removeEventListener('pointerleave', leave);
			el.removeEventListener('focus', show);
			el.removeEventListener('blur', hide);
			el.removeEventListener('click', show);
		};
	});

	$effect(() => {
		if (tip) return floating(tip, () => ({ anchor, onclose: () => (shown = false) }));
	});
</script>

<span {id} hidden>{text}</span>
{#if shown}
	<span bind:this={tip} class="sak-float sak-reason" aria-hidden="true">{text}</span>
{/if}

<style>
	.sak-reason {
		box-shadow: 0 2px 8px rgb(0 0 0 / 0.16);
		width: max-content;
		max-width: min(18rem, calc(100vw - 1rem));
		padding: 0.375rem 0.625rem;
		font-size: var(--sak-font-size-xs, 0.75rem);
		overflow-wrap: anywhere;
		pointer-events: none;
	}
</style>
