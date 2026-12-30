<script lang="ts">
	import type { Snippet } from 'svelte';
	import Button, {
		type ButtonShape,
		type ButtonSize,
		type ButtonVariant
	} from '../controls/Button.svelte';
	import MenuList from './MenuList.svelte';
	import type { MenuItem } from './menu';

	// A button that opens a list of actions; choosing one closes it. For a panel
	// of settings that stays open, use Popover.

	let {
		label,
		items,
		onselect,
		trigger,
		align = 'start',
		variant = 'secondary',
		size = 'md',
		shape,
		disabled = false,
		disabledReason,
		class: className = '',
		...rest
	}: {
		/** The button's text, and the name of the menu. With `trigger`, the button's name and tooltip. */
		label: string;
		items: MenuItem[];
		/** Receives the item's `key`. Not called for an item with `href`. */
		onselect?: (key: string) => void;
		/** What the button shows instead of `label`. */
		trigger?: Snippet;
		align?: 'start' | 'end';
		variant?: ButtonVariant;
		size?: ButtonSize;
		shape?: ButtonShape;
		disabled?: boolean;
		/** Why the menu cannot be opened now: see Button. */
		disabledReason?: string;
		/** Lands on the button, as does any other attribute. */
		class?: string;
		[key: string]: unknown;
	} = $props();

	const uid = $props.id();
	const menuId = `${uid}-menu`;

	let rootEl = $state<HTMLElement>();
	let open = $state(false);
	let initial = $state<'first' | 'last'>('first');

	const button = () => rootEl?.querySelector<HTMLElement>('button') ?? undefined;

	function show(at: 'first' | 'last') {
		initial = at;
		open = true;
	}

	function close(refocus: boolean) {
		open = false;
		if (refocus) button()?.focus({ preventScroll: true });
	}

	function onkeydown(event: KeyboardEvent) {
		if (
			open ||
			disabled ||
			disabledReason ||
			(event.key !== 'ArrowDown' && event.key !== 'ArrowUp')
		)
			return;
		event.preventDefault();
		show(event.key === 'ArrowUp' ? 'last' : 'first');
	}

	function choose(item: MenuItem) {
		// Focus first: a dialog that `onselect` opens then takes it, and returns it
		// to the button when it closes.
		close(true);
		if (item.href === undefined) onselect?.(item.key);
	}
</script>

<span bind:this={rootEl} class="sak-menu-root">
	<Button
		{...rest}
		{variant}
		{size}
		{shape}
		{disabled}
		{disabledReason}
		class={className}
		ariaLabel={trigger ? label : undefined}
		title={trigger ? label : undefined}
		aria-haspopup="menu"
		aria-expanded={open}
		aria-controls={open ? menuId : undefined}
		onclick={() => (open ? close(true) : show('first'))}
		{onkeydown}
	>
		{#if trigger}{@render trigger()}{:else}{label}{/if}
	</Button>
	{#if open}
		<MenuList
			id={menuId}
			{label}
			{items}
			{align}
			{initial}
			anchor={button()}
			onchoose={choose}
			onclose={(reason) => close(reason !== 'outside')}
		/>
	{/if}
</span>

<style>
	.sak-menu-root {
		display: inline-flex;
		max-width: 100%;
	}
</style>
