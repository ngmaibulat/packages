<script lang="ts">
	import { barPercent, type BarTone } from './bar';
	import './bar.css';

	// A level within known limits, such as disk use. For work on its way to done,
	// use ProgressBar.

	let {
		value,
		min = 0,
		max = 100,
		label,
		valueText,
		tone = 'primary',
		class: className = '',
		...rest
	}: {
		value: number;
		min?: number;
		max?: number;
		/** Names the meter; it is not drawn. */
		label: string;
		/** Read instead of the number, such as "120 GB of 500 GB". */
		valueText?: string;
		tone?: BarTone;
		class?: string;
		[key: string]: unknown;
	} = $props();
</script>

<div
	{...rest}
	class={['sak-bar', className]}
	role="meter"
	aria-label={label}
	aria-valuemin={min}
	aria-valuemax={max}
	aria-valuenow={Math.min(max, Math.max(min, value))}
	aria-valuetext={valueText}
>
	<div class="sak-bar-fill sak-bar-{tone}" style:width="{barPercent(value, min, max)}%"></div>
</div>
