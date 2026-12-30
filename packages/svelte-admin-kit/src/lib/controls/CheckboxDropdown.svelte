<script lang="ts">
	import type { Snippet } from 'svelte';
	import { floating, type CloseReason } from '../overlay/floating';
	import './inputSurface.css';
	import '../styles/touch.css';

	// A set of checkboxes folded behind a button the size of a field, for boxes
	// that are touched once and then left alone, such as a filter.
	//
	// A native <details>, for two reasons:
	//   - It opens without JavaScript, on a page whose form then works too.
	//   - It keeps its state while the page reloads its data, so a tick that
	//     submits a form does not close it.
	// Once JavaScript runs, the open panel moves to the top layer like every other
	// floating panel of the kit.

	let {
		open = $bindable(false),
		label,
		summary,
		badge,
		align = 'start',
		class: className = '',
		children
	}: {
		open?: boolean;
		/** Above the button, like a field's label. */
		label?: string;
		/** What is chosen now, not what the control is for: closed, it is all there is to read. */
		summary: string;
		/** An extra mark on the button, such as a count. */
		badge?: Snippet;
		align?: 'start' | 'end';
		/** Lands on the button. */
		class?: string;
		/** Normally a CheckboxGroup. */
		children: Snippet;
	} = $props();

	const uid = $props.id();
	let summaryEl = $state<HTMLElement>();
	let panelEl = $state<HTMLElement>();

	function close(reason: CloseReason) {
		open = false;
		if (reason === 'escape') summaryEl?.focus({ preventScroll: true });
	}

	$effect(() => {
		const panel = panelEl;
		if (!open || !panel) return;
		const stop = floating(panel, () => ({
			anchor: summaryEl,
			align,
			minWidth: 224,
			onclose: close
		}));
		return () => {
			stop();
			// Unlike the other panels this one stays in the page while closed.
			if (panel.isConnected) panel.hidePopover?.();
		};
	});
</script>

<div class="sak-check-dropdown">
	{#if label}<span class="sak-check-dropdown-label" id="{uid}-label">{label}</span>{/if}
	<details bind:open>
		<summary
			bind:this={summaryEl}
			class={['sak-input sak-input-select sak-check-dropdown-trigger', className]}
			aria-labelledby={label ? `${uid}-label ${uid}-value` : undefined}
		>
			<span class="sak-check-dropdown-value" id="{uid}-value">
				<span class="sak-check-dropdown-summary">{summary}</span>
				{@render badge?.()}
			</span>
		</summary>
		<div
			bind:this={panelEl}
			class="sak-float sak-check-dropdown-panel"
			role="group"
			aria-label={label ?? summary}
		>
			{@render children()}
		</div>
	</details>
</div>

<style>
	/* As wide as what it says, not as what contains it. */
	.sak-check-dropdown {
		display: inline-block;
		max-width: 100%;
	}

	.sak-check-dropdown-label {
		display: block;
		margin-bottom: 0.25rem;
		font-size: var(--sak-font-size-md, 0.875rem);
		font-weight: 600;
		color: var(--sak-text-muted, #475569);
	}

	.sak-check-dropdown-trigger {
		display: inline-flex;
		align-items: center;
		max-width: min(100%, 28rem);
		list-style: none;
		cursor: pointer;
		user-select: none;
	}

	/* Safari draws its own marker without this. */
	.sak-check-dropdown-trigger::-webkit-details-marker {
		display: none;
	}

	.sak-check-dropdown-value {
		display: flex;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
		min-width: 0;
	}

	.sak-check-dropdown-summary {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Until JavaScript places it, the panel hangs under the button and scrolls
	   with the page. */
	.sak-check-dropdown-panel {
		position: absolute;
		padding: 0.75rem;
	}
</style>
