<script lang="ts">
	import { untrack } from 'svelte';
	import { formatCountdown } from './countdown';

	// The time that is left until a moment. It asks the clock each time instead of
	// counting down, so a tab that slept shows the right time when it wakes.

	let {
		until,
		offset = 0,
		label,
		format = formatCountdown,
		onend,
		class: className = ''
	}: {
		/** The end, in milliseconds since 1970. */
		until: number;
		/** The server's clock minus this one, in milliseconds. A wrong clock then does no harm. */
		offset?: number;
		/** What is said before the time, such as "Time left". */
		label: string;
		/** Gets the milliseconds that are left. */
		format?: (ms: number) => string;
		/** Once for each `until`, also when it is in the past already. */
		onend?: () => void;
		class?: string;
	} = $props();

	let now = $state(Date.now());
	const left = $derived(Math.max(0, until - offset - now));

	$effect(() => {
		const end = until - offset;
		let timer: ReturnType<typeof setTimeout>;
		const tick = () => {
			// A plain value: reading `now` here would make this effect run itself again.
			const at = Date.now();
			now = at;
			if (at >= end) return untrack(() => onend?.());
			// At the next whole second of what is left, and not before it.
			timer = setTimeout(tick, (end - at) % 1000 || 1000);
		};
		tick();
		return () => clearTimeout(timer);
	});
</script>

<!-- `timer` is not announced at each change; the label is there for who reads it. -->
<span class={['sak-countdown', className]} role="timer" aria-label="{label}: {format(left)}">
	{format(left)}
</span>

<style>
	.sak-countdown {
		font-variant-numeric: tabular-nums;
		font-weight: 600;
	}
</style>
