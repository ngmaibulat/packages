<script lang="ts">
	// An action is running. Who asked for less motion sees the words instead of a
	// ring that turns. For the first load of a list or a chart use Skeleton.

	let {
		label,
		size = 'md',
		showLabel = false,
		class: className = ''
	}: {
		/** What happens now. Always read; shown with `showLabel` or without motion. */
		label: string;
		size?: 'sm' | 'md' | 'lg';
		showLabel?: boolean;
		class?: string;
	} = $props();
</script>

<span class={['sak-spin', `sak-spin-${size}`, className]} role="status">
	<span class="sak-spin-ring" aria-hidden="true"></span>
	<span class={['sak-spin-label', !showLabel && 'sak-spin-quiet']}>{label}</span>
</span>

<style>
	.sak-spin {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: var(--sak-gap, 0.5rem);
		color: var(--sak-text-muted, #475569);
		font-size: var(--sak-font-size-md, 0.875rem);
	}

	.sak-spin-ring {
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		border: 3px solid var(--sak-border, #e2e8f0);
		border-top-color: var(--sak-foreground, #020617);
		border-radius: 50%;
		animation: sak-spin-turn 0.8s linear infinite;
	}

	.sak-spin-sm .sak-spin-ring {
		width: 1rem;
		height: 1rem;
		border-width: 2px;
	}

	.sak-spin-lg .sak-spin-ring {
		width: 2.5rem;
		height: 2.5rem;
		border-width: 4px;
	}

	@keyframes sak-spin-turn {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: no-preference) {
		.sak-spin-quiet {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sak-spin-ring {
			display: none;
		}
	}
</style>
