<script lang="ts">
	import { barPercent, type BarTone } from './bar';
	import './bar.css';

	// Work on its way to done. For a level that goes up and down, such as disk
	// use, use Meter: a screen reader is told the difference.

	let {
		value,
		max = 100,
		label,
		valueText,
		tone = 'primary',
		class: className = '',
		...rest
	}: {
		/** Left out while nobody knows how far along it is. */
		value?: number;
		max?: number;
		/** Names the bar; it is not drawn. */
		label: string;
		/** Read instead of the percentage, such as "3 of 8 files". */
		valueText?: string;
		tone?: BarTone;
		class?: string;
		[key: string]: unknown;
	} = $props();

	const percent = $derived(value === undefined ? undefined : barPercent(value, 0, max));
</script>

<div
	{...rest}
	class={['sak-bar', className]}
	role="progressbar"
	aria-label={label}
	aria-valuemin={0}
	aria-valuemax={100}
	aria-valuenow={percent === undefined ? undefined : Math.round(percent)}
	aria-valuetext={valueText}
>
	<div
		class={[`sak-bar-fill sak-bar-${tone}`, percent === undefined && 'sak-bar-moving']}
		style:width={percent === undefined ? undefined : `${percent}%`}
	></div>
</div>

<style>
	.sak-bar-moving {
		width: 40%;
		animation: sak-bar-move 1.4s ease-in-out infinite alternate;
	}

	@keyframes sak-bar-move {
		from {
			margin-inline-start: 0;
		}
		to {
			margin-inline-start: 60%;
		}
	}

	/* Still, and unlike any amount of progress. */
	@media (prefers-reduced-motion: reduce) {
		.sak-bar-moving {
			width: 100%;
			opacity: 0.4;
			animation: none;
		}
	}
</style>
