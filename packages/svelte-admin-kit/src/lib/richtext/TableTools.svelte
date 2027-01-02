<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Editor } from '@tiptap/core';
	import { CellSelection } from '@tiptap/pm/tables';
	import { TextSelection } from '@tiptap/pm/state';
	import Icon from '../icon/Icon.svelte';
	import Button from '../controls/Button.svelte';
	import ContextMenu from '../overlay/ContextMenu.svelte';
	import type { MenuItem } from '../overlay/menu';
	import { richtextIcons } from './icons.js';
	import type { RichtextLabels } from './labels.js';
	import {
		TABLE_ACTIONS,
		TABLE_TOOLS,
		type DisabledTools,
		type TableAction
	} from './tableActions.js';
	import CodeTools from './CodeTools.svelte';
	import ColumnTools from './ColumnTools.svelte';
	import PropertyTools from './PropertyTools.svelte';
	import ImageTools from './ImageTools.svelte';
	import TableCaption from './TableCaption.svelte';
	import { codeAt, type CodeLanguage } from './code.js';
	import { layoutOf } from './columns.js';
	import { isProperties } from './properties.js';
	import { selectedImage } from './imageActions.js';
	import { moveEdge, withShare } from './tableWidths.js';
	import {
		headersOf,
		previewShares,
		selectLine,
		setShares,
		shownShares,
		tableAt,
		tableElement
	} from './tables.js';

	// The line below the toolbar with the tools of the selected picture (ImageTools), of the code
	// or columns around the cursor, or of the table there. For a table also a handle at the
	// current row and column, the menu of a cell, and the edges of the columns. Internal.
	//
	// The line keeps its place while the text has one of them, so that the text (and other
	// people's cursors in it) does not move as the cursor goes in and out.

	let {
		editor,
		box,
		tick,
		L,
		disabled,
		note,
		propertyNames = [],
		propertiesNote,
		upload,
		languages = [],
		captions = false
	}: {
		editor: Editor;
		/** The editor's frame: the handles are placed in it. */
		box: HTMLElement;
		/** Changes after every transaction. */
		tick: number;
		L: RichtextLabels;
		disabled: DisabledTools;
		/** Shown at the end of the line, e.g. why the tools are off. */
		note?: Snippet;
		propertyNames?: readonly string[];
		propertiesNote?: Snippet;
		/** Stores a picture; without it a picture can be neither cropped nor replaced. */
		upload?: (file: File) => Promise<{ url: string }>;
		/** The languages of code; without them there is nothing to choose. */
		languages?: readonly CodeLanguage[];
		/** Tables can be given a caption. */
		captions?: boolean;
	} = $props();

	const has = $derived.by(() => {
		void tick;
		const found = { table: false, image: false, code: false };
		editor.state.doc.descendants((node) => {
			if (node.type.name === 'table') found.table = true;
			if (node.type.name === 'image') found.image = true;
			if (node.type.spec.code && languages.length) found.code = true;
			return !(found.table && found.image && found.code) && !node.isTextblock;
		});
		return found;
	});
	const hasTable = $derived(has.table);
	const image = $derived.by(() => {
		void tick;
		return selectedImage(editor.state);
	});
	const code = $derived.by(() => {
		void tick;
		return languages.length ? codeAt(editor.state) : null;
	});
	const around = $derived.by(() => {
		void tick;
		return tableAt(editor.state);
	});
	/** Columns are stored as a table, but no row, cell or edge of them can be changed. */
	const layout = $derived(around && layoutOf(around.table));
	/** Properties too: their shape stays two columns. */
	const properties = $derived(around && isProperties(around.table) ? around.table : null);
	const rect = $derived(layout || properties ? null : around);
	const headers = $derived(rect ? headersOf(rect) : { row: false, column: false });
	const canRun = (action: TableAction) => {
		void tick;
		return !disabled[action] && TABLE_TOOLS[action].command(editor, true);
	};

	// --- width ---------------------------------------------------------------

	const width = $derived(rect ? Math.round(shownShares(editor.view, rect)[rect.left] ?? 100) : 100);
	function setWidth(input: HTMLInputElement) {
		const value = Number(input.value);
		if (rect && value > 0 && Math.round(value) !== width) {
			const shares = withShare(shownShares(editor.view, rect), rect.left, value);
			editor.view.dispatch(setShares(editor.state.tr, rect, shares));
		}
		input.value = String(width);
	}

	// --- places on the screen ---------------------------------------------------

	type Place = { row: { x: number; y: number }; column: { x: number; y: number } };
	let place = $state.raw<Place | null>(null);
	/** The edge under the pointer, and the width beside it while it is dragged. */
	let edge = $state.raw<{ x: number; y: number; height: number; text?: string } | null>(null);
	let drag: { x: number; column: number; shares: number[]; table: HTMLTableElement } | null = null;

	const content = () => box.querySelector<HTMLElement>('.rt-content')!;

	function measure() {
		const toolbar = box.querySelector<HTMLElement>('.rt-toolbar:not(.rt-table-line)');
		box.style.setProperty('--rt-toolbar-height', `${toolbar?.offsetHeight ?? 0}px`);
		const at = rect;
		const table = at && tableElement(editor.view, at);
		if (!at || !table) return (place = null);
		const cell = editor.view.nodeDOM(
			at.tableStart + at.map.map[at.top * at.map.width + at.left]!
		) as HTMLElement | null;
		if (!cell) return (place = null);
		const [frame, seen, t, c] = [box, content(), table, cell].map((el) =>
			el.getBoundingClientRect()
		);
		const y = c!.top + c!.height / 2;
		const x = c!.left + c!.width / 2;
		// A handle that has scrolled out of the text would stand over the toolbar.
		const inside = (v: number, a: number, b: number) => v > a && v < b;
		place = {
			row: inside(y, seen!.top, seen!.bottom)
				? { x: Math.max(t!.left, seen!.left + 4) - frame!.left, y: y - frame!.top }
				: { x: -99, y: -99 },
			column:
				inside(t!.top, seen!.top, seen!.bottom) && inside(x, seen!.left, seen!.right)
					? { x: x - frame!.left, y: t!.top - frame!.top }
					: { x: -99, y: -99 }
		};
	}
	$effect(() => {
		void rect;
		measure();
	});
	$effect(() => {
		if (!hasTable) return;
		const scroller = content();
		const sizes = new ResizeObserver(measure);
		sizes.observe(editor.view.dom);
		sizes.observe(box);
		scroller.addEventListener('scroll', measure, { passive: true });
		scroller.addEventListener('pointermove', onmove);
		scroller.addEventListener('pointerleave', onleave);
		scroller.addEventListener('pointerdown', ondown, true);
		scroller.addEventListener('contextmenu', oncontext);
		return () => {
			sizes.disconnect();
			scroller.removeEventListener('scroll', measure);
			scroller.removeEventListener('pointermove', onmove);
			scroller.removeEventListener('pointerleave', onleave);
			scroller.removeEventListener('pointerdown', ondown, true);
			scroller.removeEventListener('contextmenu', oncontext);
			stop?.();
		};
	});

	// --- edges of the columns -----------------------------------------------------

	const NEAR = 5;
	/** The table and the column whose right edge is at the pointer; never the last one. */
	function edgeAt(event: PointerEvent) {
		if (disabled.columnWidth || event.pointerType === 'touch') return null;
		const cell = (event.target as HTMLElement).closest?.<HTMLElement>('td, th');
		if (!cell || !editor.view.dom.contains(cell)) return null;
		const at = cell.getBoundingClientRect();
		const right = at.right - event.clientX < NEAR;
		if (!right && event.clientX - at.left >= NEAR) return null;
		const found = tableOf(cell);
		if (!found) return null;
		const place = found.map.findCell(found.cell);
		const column = right ? place.right - 1 : place.left - 1;
		if (column < 0 || column >= found.map.width - 1) return null;
		return { ...found, column, x: right ? at.right : at.left };
	}
	function tableOf(cell: HTMLElement) {
		const inner = editor.state.doc.resolve(editor.view.posAtDOM(cell, 0));
		for (let depth = inner.depth; depth > 0; depth--) {
			if (inner.node(depth).type.spec.tableRole !== 'table') continue;
			const tableStart = inner.start(depth);
			const at = tableAt(
				editor.state.apply(editor.state.tr.setSelection(TextSelection.near(inner)))
			);
			const dom = editor.view.nodeDOM(tableStart - 1);
			if (!at || at.tableStart !== tableStart || !(dom instanceof HTMLTableElement)) return null;
			if (layoutOf(at.table) || isProperties(at.table)) return null;
			return { rect: at, map: at.map, cell: at.map.map[at.top * at.map.width + at.left]!, dom };
		}
		return null;
	}
	function show(x: number, table: HTMLElement, text?: string) {
		const [frame, t] = [box.getBoundingClientRect(), table.getBoundingClientRect()];
		edge = { x: x - frame.left, y: t.top - frame.top, height: t.height, text };
	}
	function onmove(event: PointerEvent) {
		if (drag) return;
		const found = event.buttons ? null : edgeAt(event);
		if (found) show(found.x, found.dom);
		else edge = null;
	}
	const onleave = () => !drag && (edge = null);

	let stop: (() => void) | null = null;
	function ondown(event: PointerEvent) {
		const found = event.button === 0 ? edgeAt(event) : null;
		if (!found) return;
		event.preventDefault();
		event.stopPropagation();
		drag = {
			x: event.clientX,
			column: found.column,
			shares: shownShares(editor.view, found.rect),
			table: found.dom
		};
		let shares = drag.shares;
		const move = (e: PointerEvent) => {
			const total = drag!.table.getBoundingClientRect().width || 1;
			shares = moveEdge(drag!.shares, drag!.column, ((e.clientX - drag!.x) / total) * 100);
			previewShares(drag!.table, shares);
			const t = drag!.table.getBoundingClientRect();
			const left = shares.slice(0, drag!.column + 1).reduce((a, b) => a + b, 0);
			show(t.left + (t.width * left) / 100, drag!.table, `${Math.round(shares[drag!.column]!)} %`);
		};
		const done = (e?: Event) => {
			stop?.();
			// Somebody else may have changed the table meanwhile: look at it again.
			const table = drag!.table.isConnected ? tableOf(drag!.table.querySelector('td, th')!) : null;
			drag = null;
			edge = null;
			if (table && e?.type === 'pointerup' && table.map.width === shares.length)
				editor.view.dispatch(setShares(editor.state.tr, table.rect, shares));
			else if (table) previewShares(table.dom, shownShares(editor.view, table.rect));
		};
		const key = (e: KeyboardEvent) => e.key === 'Escape' && done();
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', done);
		window.addEventListener('pointercancel', done);
		window.addEventListener('keydown', key, true);
		stop = () => {
			stop = null;
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', done);
			window.removeEventListener('pointercancel', done);
			window.removeEventListener('keydown', key, true);
		};
	}

	// --- menus ----------------------------------------------------------------------

	let menu = $state.raw<{
		x: number;
		y: number;
		label: string;
		actions: readonly TableAction[];
	} | null>(null);
	const items = $derived.by((): MenuItem[] => {
		void tick;
		let group = '';
		return (menu?.actions ?? []).map((action) => {
			const tool = TABLE_TOOLS[action];
			const separator = group !== '' && group !== tool.group;
			group = tool.group;
			const checked =
				action === 'headerRow'
					? headers.row
					: action === 'headerColumn'
						? headers.column
						: undefined;
			return {
				key: action,
				label: L[tool.label],
				tone: tool.danger ? 'danger' : 'default',
				disabled: !canRun(action),
				hint: disabled[action],
				checked,
				separator
			};
		});
	});
	const TOOLS = TABLE_ACTIONS.map((action, i) => {
		const tool = TABLE_TOOLS[action];
		const before = TABLE_ACTIONS[i - 1];
		return { action, tool, first: !before || TABLE_TOOLS[before].group !== tool.group };
	});
	const ROW = TABLE_ACTIONS.filter((a) => TABLE_TOOLS[a].group === 'row' || a === 'headerRow');
	const COLUMN = TABLE_ACTIONS.filter(
		(a) => TABLE_TOOLS[a].group === 'column' || a === 'headerColumn'
	);

	function openLine(event: MouseEvent, line: 'row' | 'column') {
		const at = (event.currentTarget as HTMLElement).getBoundingClientRect();
		selectLine(editor, line);
		menu = {
			x: at.left,
			y: at.bottom + 2,
			label: line === 'row' ? L.tableRowMenu : L.tableColumnMenu,
			actions: line === 'row' ? ROW : COLUMN
		};
	}
	/** Shift keeps the menu of the browser (spelling, paste) within reach. */
	function oncontext(event: MouseEvent) {
		if (event.shiftKey && event.button === 2) return;
		const cell = (event.target as HTMLElement).closest?.('td, th');
		const { state, view } = editor;
		if (cell && view.dom.contains(cell) && event.button === 2) {
			const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
			if (!at) return;
			const { selection } = state;
			const kept =
				selection instanceof CellSelection
					? cell.classList.contains('selectedCell')
					: !selection.empty && at.pos >= selection.from && at.pos <= selection.to;
			if (!kept)
				view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(at.pos))));
		}
		const table = tableAt(editor.state);
		if (!table || layoutOf(table.table) || isProperties(table.table)) return;
		if (event.button === 2 && !cell) return;
		event.preventDefault();
		menu = { x: event.clientX, y: event.clientY, label: L.table, actions: TABLE_ACTIONS };
	}
</script>

{#if has.table || has.image || has.code}
	<div
		class="rt-toolbar rt-table-line"
		role="toolbar"
		aria-label={image
			? L.imageTools
			: code
				? L.codeBlock
				: layout
					? L.columns
					: properties
						? L.properties
						: L.tableTools}
	>
		{#if image}
			<ImageTools {editor} {image} {L} {disabled} {upload} />
		{:else if code}
			<CodeTools {editor} {code} {languages} {L} {disabled} />
		{:else if layout}
			<ColumnTools {editor} {layout} {L} {disabled} />
		{:else if properties}
			<PropertyTools
				{editor}
				table={properties}
				names={propertyNames}
				note={propertiesNote}
				{L}
				{disabled}
			/>
		{:else if rect}
			<span class="rt-table-name">{L.table}</span>
			{#if captions}
				<TableCaption {editor} {rect} {L} reason={disabled.tableCaption} />
			{/if}
			{#each TOOLS as { action, tool, first } (action)}
				{#if first}
					<span class="rt-tb-sep"></span>
				{/if}
				{#if action === 'tableDelete'}
					<label class="rt-table-width" title={disabled.columnWidth}>
						{L.tableWidth}
						<input
							type="number"
							min="1"
							max="100"
							value={width}
							disabled={Boolean(disabled.columnWidth) || rect.map.width < 2}
							onchange={(e) => setWidth(e.currentTarget)}
							onkeydown={(e) => {
								if (e.key !== 'Enter') return;
								e.preventDefault();
								setWidth(e.currentTarget);
								editor.view.focus();
							}}
						/>
					</label>
					<span class="rt-tb-sep"></span>
				{/if}
				<Button
					variant="ghost"
					size="sm"
					shape="square"
					class={tool.danger ? 'rt-tb-danger' : 'rt-tb-tone-block'}
					disabled={!canRun(action)}
					title={disabled[action] ? `${L[tool.label]}: ${disabled[action]}` : L[tool.label]}
					ariaLabel={L[tool.label]}
					ariaPressed={action === 'headerRow'
						? headers.row
						: action === 'headerColumn'
							? headers.column
							: undefined}
					onclick={() => tool.command(editor, false)}
				>
					<Icon name={tool.icon} registry={richtextIcons} />
				</Button>
			{/each}
			{@render note?.()}
		{/if}
	</div>
{/if}

{#if rect && place}
	<!-- For the pointer. From the keyboard: the line above, or the menu key in a cell. -->
	<button
		type="button"
		class="rt-table-handle rt-table-handle-row"
		style:left="{place.row.x}px"
		style:top="{place.row.y}px"
		tabindex="-1"
		aria-label={L.tableRowMenu}
		title={L.tableRowMenu}
		onclick={(e) => openLine(e, 'row')}
	></button>
	<button
		type="button"
		class="rt-table-handle rt-table-handle-column"
		style:left="{place.column.x}px"
		style:top="{place.column.y}px"
		tabindex="-1"
		aria-label={L.tableColumnMenu}
		title={L.tableColumnMenu}
		onclick={(e) => openLine(e, 'column')}
	></button>
{/if}
{#if edge}
	<div
		class="rt-table-edge"
		style:left="{edge.x}px"
		style:top="{edge.y}px"
		style:height="{edge.height}px"
	>
		{#if edge.text}<span>{edge.text}</span>{/if}
	</div>
{/if}
{#if menu}
	<ContextMenu
		label={menu.label}
		{items}
		x={menu.x}
		y={menu.y}
		onselect={(key) => TABLE_TOOLS[key as TableAction].command(editor, false)}
		onclose={() => (menu = null)}
	/>
{/if}
