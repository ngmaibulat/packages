<script lang="ts">
	import { untrack } from 'svelte';
	import MenuList from './MenuList.svelte';
	import type { MenuItem } from './menu';

	// Menu at a point, without a button. The caller renders it while it is open,
	// from a `contextmenu` event: browsers send that for a right-click, Shift+F10
	// and the menu key alike.
	//
	// Focus goes back to whatever had it when the menu opened. A right-click does
	// not focus what cannot be focused, so a caller that wants the row or node to
	// have it can focus it in `onclose`.

	let {
		label,
		items,
		x,
		y,
		onselect,
		onclose
	}: {
		/** The name of the menu. */
		label: string;
		items: MenuItem[];
		/** Viewport coordinates: the event's `clientX` and `clientY`. */
		x: number;
		y: number;
		/** Receives the item's `key`. Not called for an item with `href`. */
		onselect?: (key: string) => void;
		/** Stop rendering the menu. `chosen`: an item ran, and `onselect` follows. */
		onclose: (chosen: boolean) => void;
	} = $props();

	const uid = $props.id();
	const opener =
		typeof document === 'undefined' ? null : untrack(() => document.activeElement as HTMLElement);

	function refocus() {
		if (opener?.isConnected) opener.focus({ preventScroll: true });
	}

	function choose(item: MenuItem) {
		const { href, key } = item;
		const run = onselect;
		refocus();
		onclose(true);
		if (href === undefined) run?.(key);
	}
</script>

<MenuList
	id="{uid}-menu"
	{label}
	{items}
	anchor={{ x, y }}
	onchoose={choose}
	onclose={(reason) => {
		if (reason !== 'outside') refocus();
		onclose(false);
	}}
/>
