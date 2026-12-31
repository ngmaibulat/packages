<script lang="ts">
	import Icon from '../icon/Icon.svelte';
	import { floating, type CloseReason, type FloatingOptions } from './floating';
	import { findTyped, groupItems, moveTo, type MenuItem } from './menu';

	// The open menu, shared by Menu and ContextMenu. Internal: not exported.
	//
	// Disabled items take focus. A menu that skips them hides from a screen
	// reader both the action and the `hint` saying why it is unavailable.

	let {
		id,
		label,
		items,
		anchor,
		align = 'start',
		initial = 'first',
		onchoose,
		onclose
	}: {
		id: string;
		label: string;
		items: MenuItem[];
		anchor: FloatingOptions['anchor'];
		align?: 'start' | 'end';
		initial?: 'first' | 'last';
		/** An enabled item ran. The opener closes the menu and returns focus. */
		onchoose: (item: MenuItem) => void;
		onclose: (reason: CloseReason | 'tab') => void;
	} = $props();

	let menuEl = $state<HTMLElement>();
	const groups = $derived(groupItems(items));
	const hasMarks = $derived(items.some((item) => item.icon || item.checked !== undefined));

	let typed = '';
	let typedAt = 0;

	function elements(): HTMLElement[] {
		return [...(menuEl?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
	}

	$effect(() => {
		if (menuEl) return floating(menuEl, () => ({ anchor, align, closeOnMove: true, onclose }));
	});

	// Once, and after the effect above: what is not shown yet cannot take focus.
	$effect(() => {
		const all = elements();
		(initial === 'last' ? all.at(-1) : all[0])?.focus();
	});

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Tab') return onclose('tab');
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const all = elements();
		const current = all.indexOf(document.activeElement as HTMLElement);

		const next = moveTo(event.key, current, all.length);
		if (next !== null) {
			event.preventDefault();
			all[next].focus();
			return;
		}

		const continues = typed !== '' && event.timeStamp - typedAt < 500;
		if (event.key === 'Enter' || (event.key === ' ' && !continues)) {
			// Not left to the browser: Space does not press a link, and the key
			// must not reach the trigger once focus is back on it.
			event.preventDefault();
			if (!event.repeat) all[current]?.click();
		} else if (event.key.length === 1) {
			event.preventDefault();
			typed = (continues ? typed : '') + event.key;
			typedAt = event.timeStamp;
			const at = findTyped(
				groups.flatMap((group) => group.items.map((item) => item.label)),
				current,
				typed
			);
			all[at]?.focus();
		}
	}

	const isOff = (item: MenuItem) => Boolean(item.disabled || item.disabledReason);

	const hintOf = (item: MenuItem) => item.disabledReason || item.hint;

	function choose(event: MouseEvent, item: MenuItem) {
		if (isOff(item)) event.preventDefault();
		else onchoose(item);
	}

	/** One highlight, not two: the pointer moves the focus. */
	function onpointermove(event: PointerEvent) {
		const el = event.currentTarget as HTMLElement;
		if (document.activeElement !== el) el.focus({ preventScroll: true });
	}
</script>

{#snippet row(item: MenuItem)}
	<!-- An action's own link, so there is nothing here for a router to resolve. -->
	<svelte:element
		this={item.href !== undefined ? 'a' : 'button'}
		type={item.href !== undefined ? undefined : 'button'}
		href={isOff(item) ? undefined : item.href}
		role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
		tabindex={-1}
		aria-checked={item.checked}
		aria-disabled={isOff(item) ? 'true' : undefined}
		aria-describedby={hintOf(item) ? `${id}-${item.key}-hint` : undefined}
		class={[
			'sak-menu-item',
			item.tone === 'danger' && 'sak-menu-item-danger',
			item.checked && 'sak-menu-item-checked',
			isOff(item) && 'sak-menu-item-disabled'
		]}
		onclick={(event: MouseEvent) => choose(event, item)}
		{onpointermove}
	>
		{#if hasMarks}
			<span class="sak-menu-mark" aria-hidden="true">
				{#if item.icon}
					{@render item.icon()}
				{:else if item.checked}
					<Icon name="check" size="1rem" />
				{/if}
			</span>
		{/if}
		<span class="sak-menu-text">
			<span class={['sak-menu-label', item.labelClass]}>{item.label}</span>
			{#if hintOf(item)}
				<span class="sak-menu-hint" id="{id}-{item.key}-hint">{hintOf(item)}</span>
			{/if}
		</span>
		{#if item.shortcut}<kbd class="sak-menu-keys">{item.shortcut}</kbd>{/if}
		{#if item.icon && item.checked}
			<span class="sak-menu-mark" aria-hidden="true"><Icon name="check" size="1rem" /></span>
		{/if}
	</svelte:element>
{/snippet}

<div
	{id}
	bind:this={menuEl}
	class="sak-float sak-menu"
	role="menu"
	tabindex="-1"
	aria-label={label}
	{onkeydown}
	oncontextmenu={(event) => event.preventDefault()}
>
	{#each groups as group (group.items[0].key)}
		{#if group.separator}<div role="separator" class="sak-menu-line"></div>{/if}
		{#if group.heading !== undefined}
			<div role="group" aria-label={group.heading}>
				<div class="sak-menu-heading" aria-hidden="true">{group.heading}</div>
				{#each group.items as item (item.key)}{@render row(item)}{/each}
			</div>
		{:else}
			{#each group.items as item (item.key)}{@render row(item)}{/each}
		{/if}
	{/each}
</div>

<style>
	.sak-menu {
		min-width: 12rem;
		width: max-content;
		max-width: min(20rem, calc(100vw - 1rem));
		padding: 0.25rem;
	}

	.sak-menu:focus {
		outline: none;
	}

	.sak-menu-item {
		appearance: none;
		display: flex;
		align-items: flex-start;
		gap: var(--sak-gap, 0.5rem);
		box-sizing: border-box;
		width: 100%;
		padding: 0.375rem 0.5rem;
		border: 0;
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: start;
		text-decoration: none;
		cursor: pointer;
	}

	/* A finger needs more room than a mouse. */
	@media (pointer: coarse) {
		.sak-menu-item {
			align-items: center;
			min-height: var(--sak-height-lg, 2.75rem);
		}
	}

	.sak-menu-item:focus {
		background: var(--sak-surface-strong, #f1f5f9);
		/* Invisible, except in forced colours, where the background is dropped. */
		outline: 2px solid transparent;
		outline-offset: -2px;
	}

	.sak-menu-item-danger {
		color: var(--sak-danger-text, #b91c1c);
	}

	.sak-menu-item-checked {
		font-weight: 600;
	}

	.sak-menu-item-disabled {
		cursor: not-allowed;
	}

	.sak-menu-item-disabled .sak-menu-label,
	.sak-menu-item-disabled .sak-menu-mark {
		opacity: var(--sak-disabled-opacity, 0.55);
	}

	.sak-menu-mark {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 1rem;
		height: 1.4em;
	}

	.sak-menu-text {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.sak-menu-label,
	.sak-menu-hint {
		display: block;
	}

	.sak-menu-hint,
	.sak-menu-heading {
		font-size: var(--sak-font-size-xs, 0.75rem);
		color: var(--sak-text-subtle, #64748b);
	}

	.sak-menu-keys {
		flex: none;
		align-self: center;
		margin-inline-start: 1rem;
		font-family: inherit;
		font-size: var(--sak-font-size-xs, 0.75rem);
		font-weight: 400;
		color: var(--sak-text-subtle, #64748b);
	}

	/* There is no keyboard. */
	@media (pointer: coarse) {
		.sak-menu-keys {
			display: none;
		}
	}

	.sak-menu-hint {
		font-weight: 400;
	}

	.sak-menu-heading {
		padding: 0.375rem 0.5rem 0.125rem;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.sak-menu-line {
		margin: 0.25rem 0;
		border-top: 1px solid var(--sak-border, #e2e8f0);
	}
</style>
