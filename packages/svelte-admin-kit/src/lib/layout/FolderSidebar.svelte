<script lang="ts" module>
	export type SidebarFolder = {
		id: string;
		name: string;
		parentId: string | null;
		/** Folders beside each other stand by it, then by name. */
		position: number;
		/** The folder has a page of its own: where its name leads. */
		href?: string;
		/** The icon of that page, when it is not `itemIcon`. */
		icon?: string;
	};
	export type SidebarItem = {
		id: string;
		/** `null`, and a folder that is not in the list: the root. */
		folderId: string | null;
		label: string;
		/** A short word at the end of the row, such as a number. */
		tag?: string;
		/** Instead of `itemIcon`. */
		icon?: string;
		href: string;
	};
	export type SidebarTarget =
		{ kind: 'root' } | { kind: 'folder'; id: string } | { kind: 'item'; id: string };
	export type SidebarLabels = {
		/** The heading of the panel, and the name of the tree. */
		tree: string;
		/** The first row, such as "All files". */
		root: string;
		hide: string;
		show: string;
		/** How the shortcut is written, "Ctrl+B" or "⌘B". Without it there is no shortcut. */
		shortcut?: string;
		/** Names the edge that changes the width. */
		resize: string;
		menu: string;
		/** In place of a tree with no folder and no item. */
		empty: string;
	};
</script>

<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import type { HTMLAnchorAttributes } from 'svelte/elements';
	import { SvelteSet } from 'svelte/reactivity';
	import { dragItem } from '../drag/dragItem';
	import { ancestors, buildFolderTree, byIdMap, type TreeNode } from '../folders/folderTree';
	import { isMacPlatform, resolveSidebarPrefs, shouldToggleSidebar } from '../folders/sidebar';
	import { defaultIcons, type IconRegistry } from '../icon/icons';
	import Icon from '../icon/Icon.svelte';
	import ContextMenu from '../overlay/ContextMenu.svelte';
	import type { MenuItem } from '../overlay/menu';
	import SidePanel from './SidePanel.svelte';
	import '../styles/touch.css';

	// A tree of folders in a panel beside the content of a page. It does not know what the items are
	// and decides nothing: what may be done comes from `menuFor` and `canDrag`, and your server checks it.
	//
	// - A WAI-ARIA tree with one tab stop: arrows, Home, End, Enter, Shift+F10 or the menu key.
	// - Ctrl+B (Cmd+B on a Mac) shows and hides it, but not while a person types.
	// - Shown or hidden, the width and the opened folders are kept on the device, with `storageKey`.
	// - Below 64rem it is a drawer (SidePanel).
	// - A folder with nothing in it is pale, and is still there: everybody sees the same folders.
	// - Dragging is a second way to move something, never the only one. A finger does not drag, and a
	//   tablet has no right click, so without a mouse each row has a button for its menu.

	let {
		storageKey,
		folders,
		items,
		labels,
		currentItemId = null,
		currentFolderId = undefined,
		folderHref,
		menuFor,
		onmenu,
		canDrag,
		ondrop,
		collapsed = false,
		itemIcon = 'file',
		icons = defaultIcons,
		onopen,
		linkAttributes = {},
		children
	}: {
		/** In `localStorage`; one for each tree. Without it the state lasts for the page. */
		storageKey?: string;
		folders: SidebarFolder[];
		items: SidebarItem[];
		labels: SidebarLabels;
		currentItemId?: string | null;
		/** The folder the page shows (undefined: none; null: the root). */
		currentFolderId?: string | null;
		/** `null` = the root. */
		folderHref: (id: string | null) => string;
		/** An empty list: no menu. */
		menuFor: (target: SidebarTarget) => MenuItem[];
		onmenu: (key: string, target: SidebarTarget) => void;
		canDrag?: (target: SidebarTarget) => boolean;
		ondrop?: (dragged: SidebarTarget, folderId: string | null) => void;
		/**
		 * This page starts with the panel hidden, whatever is stored. It can be shown, and that is
		 * not stored: other pages keep their own state.
		 */
		collapsed?: boolean;
		/** The icon of an item. */
		itemIcon?: string;
		/** Where the names of icons are looked up. Yours needs `chevronRight`, `chevronDown`, `folder`, `folderOpen`, `layers` and `more`. */
		icons?: IconRegistry;
		/** Enter on a row, for a router that goes there without a click. Without it the link is clicked. */
		onopen?: (href: string) => void;
		/** More attributes for the links, such as those of a router. */
		linkAttributes?: HTMLAnchorAttributes;
		children: Snippet;
	} = $props();

	// svelte-ignore state_referenced_locally
	const initial = readPrefs(storageKey);
	// The stored choice, and what this page shows (`collapsed` hides it here only).
	let storedOpen = initial.open;
	// A toggle writes `open` directly; a change of `collapsed` (another page) resets it.
	let open = $derived(collapsed ? false : storedOpen);
	let width = $state(initial.width);
	// Filled after mount, not here: the server renders every folder closed, and
	// an icon drawn by {@html} keeps the server's markup through hydration — a
	// folder opened from storage before hydration showed a closed arrow.
	const expanded = new SvelteSet<string>();
	let drawerOpen = $state(false);
	let panel = $state<{ toggle: () => void }>();
	let showEl = $state<HTMLButtonElement>();
	let mac = $state(false);

	function readPrefs(key?: string) {
		try {
			return resolveSidebarPrefs(
				!key || typeof localStorage === 'undefined' ? null : localStorage.getItem(key)
			);
		} catch {
			return resolveSidebarPrefs(null);
		}
	}

	function savePrefs() {
		if (!storageKey) return;
		try {
			localStorage.setItem(
				storageKey,
				JSON.stringify({ open: storedOpen, width, expanded: [...expanded] })
			);
		} catch {
			// Private mode: the state lasts for the page only.
		}
	}

	$effect(() => {
		untrack(() => {
			for (const id of initial.expanded) expanded.add(id);
		});
		mac = isMacPlatform(navigator);
	});

	const byId = $derived(byIdMap(folders));
	const tree = $derived(buildFolderTree(folders, items, (i) => i.label));
	/** The items below, the pages of folders among them; its own page is not one of them. */
	const below = (n: TreeNode<SidebarFolder, SidebarItem>): number =>
		n.items.length + n.children.reduce((sum, c) => sum + below(c) + (c.folder.href ? 1 : 0), 0);

	// The current item's (or folder's) folders are opened.
	$effect(() => {
		const item = currentItemId ? items.find((i) => i.id === currentItemId) : undefined;
		const start = item?.folderId ?? currentFolderId ?? null;
		if (!start || !byId.has(start)) return;
		let changed = false;
		for (const f of [byId.get(start)!, ...ancestors(start, byId)]) {
			if (expanded.has(f.id)) continue;
			expanded.add(f.id);
			changed = true;
		}
		if (changed) savePrefs();
	});

	async function onToggled() {
		if (!collapsed) storedOpen = open;
		savePrefs();
		await tick();
		// Hidden with its own button, or shown with the other: that button is gone.
		const at = document.activeElement;
		if (at !== document.body && at !== showEl) return;
		if (open) focusRow(tabKey ?? 'root');
		else showEl?.focus();
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (!labels.shortcut || !shouldToggleSidebar(event, mac)) return;
		event.preventDefault();
		panel?.toggle();
	}

	// --- the tree -----------------------------------------------------------

	type Row =
		| { kind: 'root'; key: string; level: 1 }
		| { kind: 'folder'; key: string; node: TreeNode<SidebarFolder, SidebarItem>; level: number }
		| { kind: 'item'; key: string; item: SidebarItem; level: number };

	/** The rows the keyboard walks: what is visible, in order. */
	const rows = $derived.by(() => {
		const out: Row[] = [{ kind: 'root', key: 'root', level: 1 }];
		const walk = (
			nodes: TreeNode<SidebarFolder, SidebarItem>[],
			list: SidebarItem[],
			level: number
		) => {
			for (const n of nodes) {
				out.push({ kind: 'folder', key: `f:${n.folder.id}`, node: n, level });
				if (expanded.has(n.folder.id)) walk(n.children, n.items, level + 1);
			}
			for (const it of list) out.push({ kind: 'item', key: `i:${it.id}`, item: it, level });
		};
		walk(tree.roots, tree.items, 2);
		return out;
	});

	const currentKey = $derived(
		currentItemId
			? `i:${currentItemId}`
			: currentFolderId
				? `f:${currentFolderId}`
				: currentFolderId === null
					? 'root'
					: null
	);
	let focusKey = $state<string | null>(null);
	const tabKey = $derived(
		rows.some((r) => r.key === focusKey)
			? focusKey
			: rows.some((r) => r.key === currentKey)
				? currentKey
				: 'root'
	);
	let treeEl = $state<HTMLElement>();

	function focusRow(key: string) {
		focusKey = key;
		queueMicrotask(() => rowEl(key)?.focus());
	}
	function rowEl(key: string) {
		return treeEl?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
	}

	function targetOf(row: Row): SidebarTarget {
		if (row.kind === 'root') return { kind: 'root' };
		if (row.kind === 'folder') return { kind: 'folder', id: row.node.folder.id };
		return { kind: 'item', id: row.item.id };
	}

	function hrefOf(row: Row): string {
		if (row.kind === 'root') return folderHref(null);
		if (row.kind === 'folder') return row.node.folder.href ?? folderHref(row.node.folder.id);
		return row.item.href;
	}

	function setExpanded(id: string, on: boolean) {
		if (on) expanded.add(id);
		else expanded.delete(id);
		savePrefs();
	}

	function parentKey(row: Row): string | null {
		if (row.kind === 'root') return null;
		const pid = row.kind === 'folder' ? row.node.folder.parentId : row.item.folderId;
		return pid && byId.has(pid) ? `f:${pid}` : 'root';
	}

	function onTreeKeydown(event: KeyboardEvent) {
		const at = rows.findIndex((r) => r.key === tabKey);
		const row = rows[at];
		if (!row) return;
		const move = (i: number) => {
			event.preventDefault();
			focusRow(rows[Math.max(0, Math.min(rows.length - 1, i))].key);
		};
		switch (event.key) {
			case 'ArrowDown':
				return move(at + 1);
			case 'ArrowUp':
				return move(at - 1);
			case 'Home':
				return move(0);
			case 'End':
				return move(rows.length - 1);
			case 'ArrowRight':
				if (row.kind === 'folder') {
					event.preventDefault();
					if (!expanded.has(row.node.folder.id)) setExpanded(row.node.folder.id, true);
					else if (rows[at + 1]?.level > row.level) focusRow(rows[at + 1].key);
				}
				return;
			case 'ArrowLeft': {
				event.preventDefault();
				if (row.kind === 'folder' && expanded.has(row.node.folder.id))
					return setExpanded(row.node.folder.id, false);
				const p = parentKey(row);
				if (p) focusRow(p);
				return;
			}
			case 'Enter':
				event.preventDefault();
				if (onopen) onopen(hrefOf(row));
				else rowEl(row.key)?.click();
				return;
			case 'ContextMenu':
				event.preventDefault();
				openMenuAt(row, event.target as HTMLElement);
				return;
			case 'F10':
				if (event.shiftKey) {
					event.preventDefault();
					openMenuAt(row, event.target as HTMLElement);
				}
				return;
		}
	}

	// --- the context menu ----------------------------------------------------

	let menu = $state<{
		x: number;
		y: number;
		items: MenuItem[];
		returnKey: string;
	} | null>(null);
	// What the menu was opened on. The kit closes the menu first and reports the
	// choice after that, so `menu` is already null when `onmenu` needs the target.
	let menuTarget: SidebarTarget | null = null;

	function openMenu(target: SidebarTarget, x: number, y: number, returnKey: string) {
		const list = menuFor(target);
		if (!list.length) return;
		menuTarget = target;
		menu = { x, y, items: list, returnKey };
	}

	function openMenuAt(row: Row, el: HTMLElement) {
		const r = el.getBoundingClientRect();
		openMenu(targetOf(row), r.left + 24, r.bottom, row.key);
	}

	function onRowContextmenu(event: MouseEvent, row: Row) {
		event.preventDefault();
		event.stopPropagation();
		focusKey = row.key;
		openMenu(targetOf(row), event.clientX, event.clientY, row.key);
	}

	function closeMenu(chosen = false) {
		const back = menu?.returnKey;
		menu = null;
		if (back && !chosen) focusRow(back);
	}

	// --- drag and drop -------------------------------------------------------

	/** The row a dragged one would be dropped on. */
	let dropKey = $state<string | null>(null);

	function dropFolderOf(row: Row): string | null | undefined {
		if (row.kind === 'root') return null;
		if (row.kind === 'folder') return row.node.folder.id;
		return undefined;
	}

	/** The folder's row (or the root's) under the pointer, by its key. */
	function dropRowAt(dragged: Row, x: number, y: number): string | null {
		const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-key]');
		if (!el || !treeEl?.contains(el) || el.dataset.key === dragged.key) return null;
		const row = rows.find((r) => r.key === el.dataset.key);
		return row && dropFolderOf(row) !== undefined ? row.key : null;
	}

	function dropOn(dragged: Row, key: string) {
		dropKey = null;
		const row = rows.find((r) => r.key === key);
		const to = row && dropFolderOf(row);
		if (to !== undefined) ondrop?.(targetOf(dragged), to);
	}

	const withShortcut = (text: string) => (labels.shortcut ? `${text} (${labels.shortcut})` : text);
</script>

<svelte:window onkeydown={onWindowKeydown} />

{#snippet treeRow(row: Row)}
	{@const isCurrent = row.key === currentKey}
	{@const isFolder = row.kind === 'folder'}
	{@const folderOpen = row.kind === 'folder' && expanded.has(row.node.folder.id)}
	{@const count = row.kind === 'folder' ? below(row.node) : 0}
	{@const muted = row.kind === 'folder' && !row.node.folder.href && !count}
	<a
		{...linkAttributes}
		role="treeitem"
		href={hrefOf(row)}
		data-key={row.key}
		tabindex={row.key === tabKey ? 0 : -1}
		aria-level={row.level}
		title={row.kind === 'folder'
			? row.node.folder.name
			: row.kind === 'item'
				? row.item.label
				: labels.root}
		aria-selected={isCurrent}
		aria-current={isCurrent ? 'page' : undefined}
		aria-expanded={isFolder ? folderOpen : undefined}
		{@attach dragItem<string>(() => ({
			disabled: row.kind === 'root' || !ondrop || !canDrag?.(targetOf(row)),
			targetAt: (x, y) => dropRowAt(row, x, y),
			onover: (key) => (dropKey = key),
			ondrop: (key) => dropOn(row, key),
			oncancel: () => (dropKey = null)
		}))}
		class={[
			'sak-folders-row',
			isCurrent && 'sak-folders-current',
			muted && 'sak-folders-pale',
			dropKey === row.key && 'sak-folders-drop'
		]}
		style:padding-inline-start="{(row.level - 1) * 14 + 4}px"
		onfocus={() => (focusKey = row.key)}
		oncontextmenu={(e) => onRowContextmenu(e, row)}
		onclick={() => (drawerOpen = false)}
	>
		{#if row.kind === 'folder'}
			<span
				role="presentation"
				class="sak-folders-fold"
				onclick={(e) => {
					e.preventDefault();
					e.stopPropagation();
					setExpanded(row.node.folder.id, !folderOpen);
				}}
			>
				<Icon name={folderOpen ? 'chevronDown' : 'chevronRight'} registry={icons} size={14} />
			</span>
			<Icon
				name={row.node.folder.href
					? (row.node.folder.icon ?? itemIcon)
					: folderOpen
						? 'folderOpen'
						: 'folder'}
				registry={icons}
				size={16}
				class="sak-folders-icon"
			/>
			<span class="sak-folders-name">{row.node.folder.name}</span>
			{#if count > 0}
				<span class="sak-folders-end">{count}</span>
			{/if}
		{:else if row.kind === 'item'}
			<span class="sak-folders-nofold"></span>
			<Icon
				name={row.item.icon ?? itemIcon}
				registry={icons}
				size={16}
				class="sak-folders-icon sak-folders-dim"
			/>
			<span class="sak-folders-name">{row.item.label}</span>
			{#if row.item.tag}<span class="sak-folders-end sak-folders-tag">{row.item.tag}</span>{/if}
		{:else}
			<Icon name="layers" registry={icons} size={16} class="sak-folders-icon" />
			<span class="sak-folders-name">{labels.root}</span>
		{/if}
		<!-- The keyboard opens the same menu on the row itself. -->
		<!-- svelte-ignore a11y_click_events_have_key_events -->
		<span
			role="button"
			tabindex="-1"
			aria-label={labels.menu}
			class="sak-folders-more"
			onclick={(e) => {
				e.preventDefault();
				e.stopPropagation();
				focusKey = row.key;
				const r = e.currentTarget.getBoundingClientRect();
				openMenu(targetOf(row), r.left, r.bottom, row.key);
			}}
		>
			<Icon name="more" registry={icons} size={14} />
		</span>
	</a>
{/snippet}

<div class="sak-folders">
	<SidePanel
		bind:this={panel}
		title={labels.tree}
		{width}
		onresize={(w) => {
			width = w;
			savePrefs();
		}}
		bind:collapsed={() => !open, (hidden) => (open = !hidden)}
		oncollapse={onToggled}
		drawerBelow="64rem"
		bind:drawerOpen
		hideLabel={withShortcut(labels.hide)}
		closeLabel={labels.hide}
		resizeLabel={labels.resize}
	>
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="sak-folders-area"
			oncontextmenu={(e) => {
				if (e.target === e.currentTarget) {
					e.preventDefault();
					openMenu({ kind: 'root' }, e.clientX, e.clientY, 'root');
				}
			}}
		>
			<ul
				bind:this={treeEl}
				role="tree"
				aria-label={labels.tree}
				class="sak-folders-tree"
				onkeydown={onTreeKeydown}
			>
				{#each rows as row (row.key)}
					<li role="none">{@render treeRow(row)}</li>
				{/each}
			</ul>
			{#if !folders.length && !items.length}
				<p class="sak-folders-empty">{labels.empty}</p>
			{/if}
		</div>
		<!-- Inside the panel: a drawer is modal, and what is outside it cannot be used. -->
		{#if menu}
			<ContextMenu
				label={labels.menu}
				items={menu.items}
				x={menu.x}
				y={menu.y}
				onselect={(key) => {
					if (menuTarget) onmenu(key, menuTarget);
				}}
				onclose={closeMenu}
			/>
		{/if}
	</SidePanel>
	<div class="sak-folders-content">
		<button
			bind:this={showEl}
			type="button"
			class={['sak-folders-show', open && 'sak-folders-show-narrow']}
			title={withShortcut(labels.show)}
			onclick={() => panel?.toggle()}
		>
			<Icon name="sidePanel" registry={icons} size={14} />
			{labels.show}
			{#if labels.shortcut}<kbd>{labels.shortcut}</kbd>{/if}
		</button>
		{@render children()}
	</div>
</div>

<style>
	.sak-folders {
		display: flex;
		gap: 1rem;
		min-width: 0;
	}

	.sak-folders-content {
		flex: 1;
		min-width: 0;
	}

	.sak-folders-area {
		min-height: 100%;
	}

	.sak-folders-tree {
		display: grid;
		gap: 1px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.sak-folders-tree > li {
		min-width: 0;
	}

	.sak-folders-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 0.375rem;
		min-width: 0;
		padding-block: 0.25rem;
		padding-inline-end: 0.5rem;
		border-radius: var(--sak-radius-sm, 0.5rem);
		outline: none;
		color: var(--sak-foreground, #020617);
		font-size: var(--sak-font-size-md, 0.875rem);
		line-height: 1.25rem;
		text-decoration: none;
	}

	.sak-folders-row:hover {
		background: var(--sak-surface-strong, #f1f5f9);
	}

	.sak-folders-pale {
		color: var(--sak-text-muted, #475569);
		opacity: 0.7;
	}

	.sak-folders-current,
	.sak-folders-current:hover {
		background: var(--sak-selected-bg, #dbeafe);
		color: var(--sak-selected-text, #1e40af);
		font-weight: 500;
	}

	.sak-folders-row:focus-visible {
		box-shadow: 0 0 0 var(--sak-focus-ring-width, 2px) var(--sak-focus-ring, #94a3b8);
	}

	.sak-folders-drop {
		box-shadow: 0 0 0 2px var(--sak-link-text, #2563eb);
	}

	.sak-folders-fold {
		display: inline-flex;
		flex: none;
		padding: 0.125rem;
		border-radius: 0.25rem;
	}

	.sak-folders-fold:hover {
		background: var(--sak-border, #e2e8f0);
	}

	/* As wide as the arrow of a folder. */
	.sak-folders-nofold {
		flex: none;
		width: 18px;
	}

	.sak-folders-row :global(.sak-folders-icon) {
		flex: none;
	}

	.sak-folders-row :global(.sak-folders-dim),
	.sak-folders-end {
		color: var(--sak-text-muted, #475569);
	}

	.sak-folders-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sak-folders-end {
		flex: none;
		margin-inline-start: auto;
		font-size: var(--sak-font-size-xs, 0.75rem);
		line-height: 1rem;
	}

	.sak-folders-tag {
		font-family: var(--sak-font-mono, ui-monospace, monospace);
	}

	.sak-folders-more {
		display: none;
		flex: none;
		margin: -0.25rem -0.25rem -0.25rem auto;
		padding: 0.25rem 0.5rem;
		border-radius: 0.25rem;
		color: var(--sak-text-muted, #475569);
	}

	.sak-folders-end + .sak-folders-more {
		margin-inline-start: 0;
	}

	@media (hover: none) {
		.sak-folders-more {
			display: inline-flex;
		}
	}

	.sak-folders-empty {
		margin: 0;
		padding: 0.75rem 0.5rem;
		font-size: var(--sak-font-size-xs, 0.75rem);
		color: var(--sak-text-muted, #475569);
	}

	.sak-folders-show {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		margin: 0 0 0.5rem;
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--sak-border, #e2e8f0);
		border-radius: var(--sak-radius-sm, 0.5rem);
		background: transparent;
		color: var(--sak-text-muted, #475569);
		font: inherit;
		font-size: var(--sak-font-size-xs, 0.75rem);
		line-height: 1rem;
		cursor: pointer;
	}

	.sak-folders-show:hover {
		background: var(--sak-surface-strong, #f1f5f9);
	}

	.sak-folders-show:focus-visible {
		outline: var(--sak-focus-ring-width, 2px) solid var(--sak-focus-ring, #94a3b8);
		outline-offset: var(--sak-focus-ring-offset, 2px);
	}

	.sak-folders-show kbd {
		font-family: var(--sak-font-mono, ui-monospace, monospace);
		font-size: inherit;
	}

	@media (pointer: coarse) {
		.sak-folders-show kbd {
			display: none;
		}
	}

	/* The panel is there; below this width it is a drawer, and needs its button. */
	@media (min-width: 64rem) {
		.sak-folders-show-narrow {
			display: none;
		}
	}

	/* The copy of a dragged row is as wide as the rows below it and would lie on
	   their names: it goes below the pointer, with a background of its own. */
	:global(.sak-drag-picture[role='treeitem']) {
		translate: 1.5rem 1.25rem;
		width: auto !important;
		max-width: 16rem;
		background: var(--sak-surface, #fff);
	}
</style>
