<script lang="ts">
	// On or off, at once. A checkbox is for a form, which waits for "Save".
	//
	// `onchange` may return a promise: until it ends the switch shows the new state and
	// is busy; when it fails (or gives `false`) the old state comes back. Say why beside it.

	let {
		checked = $bindable(false),
		onchange,
		label,
		ariaLabel,
		help,
		disabled = false,
		disabledReason,
		size = 'md',
		id,
		class: className = ''
	}: {
		checked?: boolean;
		/** Reject, or answer `false`, for "not saved". */
		onchange?: (checked: boolean) => unknown;
		/** Text beside the switch; it can be pressed too. */
		label?: string;
		/** Instead of `label`, where the text stands elsewhere. */
		ariaLabel?: string;
		help?: string;
		/** For a short state. Where the person can do something about it, say why. */
		disabled?: boolean;
		/** Why it cannot be used now. It keeps the focus, and the reason is shown under it and read. */
		disabledReason?: string;
		size?: 'sm' | 'md';
		id?: string;
		class?: string;
	} = $props();

	const uid = $props.id();
	const controlId = $derived(id ?? `${uid}-switch`);
	const note = $derived(disabledReason || help);
	let busy = $state(false);

	async function toggle() {
		if (busy || disabledReason) return;
		const before = checked;
		checked = !before;
		if (!onchange) return;
		busy = true;
		try {
			if ((await onchange(!before)) === false) checked = before;
		} catch {
			checked = before;
		} finally {
			busy = false;
		}
	}
</script>

<div class={['sak-switch-row', size, className]}>
	<button
		type="button"
		role="switch"
		id={controlId}
		class="sak-switch"
		aria-checked={checked}
		aria-label={ariaLabel}
		aria-describedby={note ? `${uid}-note` : undefined}
		aria-busy={busy || undefined}
		aria-disabled={disabledReason ? true : undefined}
		{disabled}
		onclick={toggle}
	>
		<span class="sak-switch-knob"></span>
	</button>
	{#if label}<label for={controlId}>{label}</label>{/if}
	{#if note}<p id="{uid}-note">{note}</p>{/if}
</div>

<style>
	.sak-switch-row {
		--h: 1.25rem;
		display: inline-grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: 0 var(--sak-gap, 0.5rem);
		max-width: 100%;
	}

	.sm {
		--h: 1rem;
	}

	.sak-switch {
		position: relative;
		box-sizing: border-box;
		width: calc(var(--h) * 1.8);
		height: var(--h);
		padding: 0;
		border: 1px solid var(--sak-text-subtle, #64748b);
		border-radius: 999px;
		background: var(--sak-surface-strong, #f1f5f9);
		cursor: pointer;
		transition: background-color 120ms ease;
	}

	.sak-switch-knob {
		position: absolute;
		top: 2px;
		left: 2px;
		width: calc(var(--h) - 6px);
		height: calc(var(--h) - 6px);
		border-radius: 50%;
		background: var(--sak-text-subtle, #64748b);
		transition: translate 120ms ease;
	}

	.sak-switch[aria-checked='true'] {
		border-color: var(--sak-primary-bg, #0f172a);
		background: var(--sak-primary-bg, #0f172a);
	}

	.sak-switch[aria-checked='true'] .sak-switch-knob {
		translate: calc(var(--h) * 0.8);
		background: var(--sak-primary-text, #ffffff);
	}

	.sak-switch:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: var(--sak-focus-ring-offset, 2px);
	}

	.sak-switch:disabled,
	.sak-switch[aria-disabled='true'],
	.sak-switch[aria-busy='true'] {
		opacity: var(--sak-disabled-opacity, 0.55);
	}

	.sak-switch:disabled,
	.sak-switch[aria-disabled='true'] {
		cursor: not-allowed;
	}

	.sak-switch[aria-busy='true'] {
		cursor: progress;
	}

	label {
		font-size: var(--sak-font-size-md, 0.875rem);
		color: var(--sak-foreground, #020617);
		cursor: pointer;
		overflow-wrap: anywhere;
	}

	p {
		grid-column: 1 / -1;
		margin: 0.125rem 0 0;
		font-size: var(--sak-font-size-xs, 0.75rem);
		color: var(--sak-text-subtle, #64748b);
		overflow-wrap: anywhere;
	}

	label ~ p {
		grid-column: 2;
	}

	@media (pointer: coarse) {
		.sak-switch::after {
			position: absolute;
			inset-block: min(0px, (100% - var(--sak-touch-size, 44px)) / 2);
			inset-inline: -0.25rem;
			content: '';
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sak-switch,
		.sak-switch-knob {
			transition: none;
		}
	}
</style>
