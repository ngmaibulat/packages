<script lang="ts">
	import { tick, untrack } from 'svelte';
	import Icon from '../icon/Icon.svelte';
	import Popover from '../overlay/Popover.svelte';
	import type { ButtonSize } from './Button.svelte';
	import type { ColorOption } from './colorPicker';
	import { moveIn } from './roving';

	// One of a few fixed colours. The button shows the chosen one with its name; the
	// panel shows all of them as radio buttons. Arrows only move: Enter, Space or a
	// click chooses, because choosing may save at once.

	let {
		options,
		value = '',
		onselect,
		ariaLabel,
		clearLabel,
		placeholder = '',
		columns = 5,
		size = 'md',
		disabled = false,
		disabledReason,
		class: className = ''
	}: {
		options: readonly ColorOption[];
		/** Empty: no colour. */
		value?: string;
		/** `''` for "no colour", only with `clearLabel`. */
		onselect: (value: string) => void;
		/** What the colour is for. The button says it before the name of the colour. */
		ariaLabel: string;
		/** Adds a choice without a colour, and is its name. */
		clearLabel?: string;
		/** On the button while nothing is chosen. Default: `clearLabel`. */
		placeholder?: string;
		columns?: number;
		size?: ButtonSize;
		disabled?: boolean;
		disabledReason?: string;
		/** Lands on the button. */
		class?: string;
	} = $props();

	let open = $state(false);
	let rootEl = $state<HTMLElement>();
	let listEl = $state<HTMLElement>();
	const current = $derived(options.find((o) => o.value === value));
	const text = $derived(current?.label ?? (placeholder || clearLabel || ariaLabel));
	/** The swatch that Tab comes to. */
	let at = $state(0);

	$effect(() => {
		if (!open || !listEl) return;
		const list = listEl;
		// Only when it opens: a list given anew by the caller must not move the focus.
		untrack(() => {
			const chosen = options.findIndex((o) => o.value === value);
			at = chosen < 0 && clearLabel ? options.length : Math.max(0, chosen);
		});
		// After the panel has its place: focus must not scroll the page.
		void tick().then(() => radios(list)[untrack(() => at)]?.focus({ preventScroll: true }));
	});

	const radios = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('[role="radio"]')];

	function choose(next: string) {
		open = false;
		rootEl?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
		if (next !== value) onselect(next);
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const all = radios(event.currentTarget as HTMLElement);
		const from = all.indexOf(event.target as HTMLElement);
		if (from < 0) return;
		const last = options.length - 1;
		let next: number | null;
		if (from > last) {
			// The line "no colour" stands under the swatches.
			next = event.key === 'Home' ? 0 : ['ArrowUp', 'ArrowLeft'].includes(event.key) ? last : null;
		} else {
			next = moveIn(event.key, from, options.length, columns);
			if (next === from && clearLabel && ['ArrowDown', 'ArrowRight'].includes(event.key))
				next = options.length;
		}
		if (next === null) return;
		event.preventDefault();
		event.stopPropagation();
		all[next]?.focus();
	}
</script>

<span bind:this={rootEl} class="sak-color">
	<Popover
		bind:open
		label={text}
		ariaLabel="{ariaLabel}: {text}"
		{size}
		{disabled}
		{disabledReason}
		width="auto"
		class={['sak-color-button', className].filter(Boolean).join(' ')}
		style={current ? `background: ${current.background}; color: ${current.foreground}` : undefined}
	>
		{#snippet trigger()}
			<span class="sak-color-name">{text}</span>
			<Icon name="chevronDown" size="0.875rem" />
		{/snippet}
		<!-- the swatches take the focus -->
		<!-- svelte-ignore a11y_interactive_supports_focus -->
		<div bind:this={listEl} role="radiogroup" aria-label={ariaLabel} {onkeydown}>
			<div class="sak-color-swatches" style:--columns={columns}>
				{#each options as option, i (option.value)}
					<button
						type="button"
						role="radio"
						class="sak-color-swatch"
						aria-checked={option.value === value}
						aria-label={option.label}
						title={option.label}
						tabindex={i === at ? 0 : -1}
						style:background={option.background}
						style:color={option.foreground}
						onfocus={() => (at = i)}
						onclick={() => choose(option.value)}
					>
						{#if option.value === value}<Icon name="check" size="1.125rem" />{:else}<span
								aria-hidden="true"
							>
								A
							</span>{/if}
					</button>
				{/each}
			</div>
			{#if clearLabel}
				<button
					type="button"
					role="radio"
					class="sak-color-none"
					aria-checked={!current}
					tabindex={at === options.length ? 0 : -1}
					onfocus={() => (at = options.length)}
					onclick={() => choose('')}
				>
					<span class="sak-color-mark">
						{#if !current}<Icon name="check" size="1rem" />{/if}
					</span>
					{clearLabel}
				</button>
			{/if}
		</div>
	</Popover>
</span>

<style>
	.sak-color {
		display: inline-flex;
		max-width: 100%;
	}

	.sak-color-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-align: start;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sak-color-swatches {
		display: grid;
		grid-template-columns: repeat(var(--columns), 2.375rem);
		gap: 0.375rem;
	}

	.sak-color-swatch {
		display: grid;
		place-items: center;
		height: 2.375rem;
		padding: 0;
		border: 1px solid var(--sak-input-border, #cbd5e1);
		border-radius: var(--sak-radius-sm, 0.5rem);
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}

	.sak-color-swatch[aria-checked='true'] {
		border: 2px solid currentColor;
	}

	.sak-color-none {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		width: 100%;
		min-height: 2.25rem;
		margin-top: 0.375rem;
		padding: 0 0.25rem;
		border: 0;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: transparent;
		color: var(--sak-foreground, #020617);
		font: inherit;
		font-size: var(--sak-font-size-md, 0.875rem);
		text-align: start;
		cursor: pointer;
	}

	.sak-color-none:hover {
		background: var(--sak-surface-strong, #f1f5f9);
	}

	.sak-color-mark {
		display: inline-flex;
		width: 1rem;
	}

	button:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: 2px;
	}

	@media (pointer: coarse) {
		.sak-color-swatches {
			grid-template-columns: repeat(var(--columns), max(2.375rem, var(--sak-touch-size, 44px)));
		}

		.sak-color-swatch,
		.sak-color-none {
			min-height: max(2.375rem, var(--sak-touch-size, 44px));
		}
	}
</style>
