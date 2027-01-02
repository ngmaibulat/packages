import type { Editor } from '@tiptap/core';
import { Table } from '@tiptap/extension-table';
import { Fragment, Slice, type Node } from '@tiptap/pm/model';
import { Plugin, type EditorState, type Transaction } from '@tiptap/pm/state';
import {
	CellSelection,
	isInTable,
	selectedRect,
	TableMap,
	type TableRect
} from '@tiptap/pm/tables';
import type { EditorView, NodeView } from '@tiptap/pm/view';
import { COLUMN_LAYOUTS, columnsAt, isColumnLayout, layoutOf, leaveColumns } from './columns.js';
import { isProperties, PROPERTIES_LAYOUT, propertiesAt, PROPERTY_SHARES } from './properties.js';
import { refId } from './refId.js';
import { columnShares, storedWidths } from './tableWidths.js';

const cellsOf = (row: Node | null | undefined) =>
	Array.from({ length: row?.childCount ?? 0 }, (_, i) => row!.child(i));

/** Percent for each column of a table node, or null. */
export const sharesOf = (table: Node): number[] | null => {
	const layout = layoutOf(table);
	if (isProperties(table)) return [...PROPERTY_SHARES];
	return layout ? [...COLUMN_LAYOUTS[layout]] : columnShares(cellsOf(table.firstChild));
};

const isTableLayout = (value: unknown): value is string =>
	value === PROPERTIES_LAYOUT || isColumnLayout(value);

/** The longest caption of a table. */
export const TABLE_CAPTION_MAX = 500;
/** The caption that is drawn above a table, or null. Columns and properties have none. */
export const tableCaptionOf = (table: {
	attrs?: Record<string, unknown> | null;
}): string | null => {
	const { caption, layout } = table.attrs ?? {};
	return (
		(!isTableLayout(layout) &&
			typeof caption === 'string' &&
			caption.replace(/\s+/g, ' ').trim()) ||
		null
	);
};

/** Marks a table that is columns. */
export const COLUMNS = 'rt-columns';
/** Marks a table that is properties. */
export const PROPERTIES = 'rt-properties';
/** For a screen reader columns are text, not a table. Properties are one: each name heads its row. */
const layoutAttributes = (node: Node): Record<string, string> => {
	if (isProperties(node)) return { class: PROPERTIES, 'data-layout': PROPERTIES_LAYOUT };
	const layout = layoutOf(node);
	return layout ? { class: COLUMNS, 'data-layout': layout, role: 'presentation' } : {};
};

/** Marks a table whose columns have widths; content.css draws it as wide as the text. */
const SIZED = 'rt-table-sized';

/**
 * A table without widths is stored and drawn as before. One with widths takes the
 * whole width of the text, and its columns are percentages of it.
 */
export const SizedTable = Table.extend({
	addAttributes() {
		return {
			...this.parent?.(),
			// Drawn by the node, above the rows.
			caption: {
				default: null as string | null,
				rendered: false,
				parseHTML: (element: HTMLElement) =>
					element
						.querySelector(':scope > caption')
						?.textContent?.replace(/\s+/g, ' ')
						.trim()
						.slice(0, TABLE_CAPTION_MAX) || null
			},
			layout: {
				default: null as string | null,
				rendered: false,
				parseHTML: (element: HTMLElement) => {
					const layout = element.getAttribute('data-layout');
					return isTableLayout(layout) ? layout : null;
				}
			},
			refId
		};
	},

	// The caption is an attribute: its words are not text of the first cell as well.
	parseHTML() {
		return [{ tag: 'table', contentElement: withoutCaption }];
	},

	renderHTML(props) {
		const shares = sharesOf(props.node);
		const caption = tableCaptionOf(props.node);
		const above = caption ? [['caption', {}, caption] as const] : [];
		if (!shares) {
			const drawn = this.parent!(props) as unknown as [string, object, ...unknown[]];
			return [drawn[0], drawn[1], ...above, ...drawn.slice(2)] as unknown as [string];
		}
		const { class: own, ...rest } = props.HTMLAttributes as Record<string, unknown>;
		const { class: kind, ...layout } = layoutAttributes(props.node);
		return [
			'table',
			{ ...rest, ...layout, class: [SIZED, kind, own].filter(Boolean).join(' ') },
			...above,
			['colgroup', {}, ...shares.map((s) => ['col', { style: `width: ${s}%` }] as const)],
			['tbody', 0]
		];
	},

	// The widths are in the cells, so a change of them would not draw the table again.
	addNodeView() {
		return ({ node, HTMLAttributes }) => new SizedTableView(node, HTMLAttributes);
	},

	addKeyboardShortcuts() {
		const parent = this.parent?.() ?? {};
		return {
			...parent,
			// In a table, Tab in the last cell adds a row. Columns have one row: it goes to the text below.
			Tab: (props) => {
				const columns = columnsAt(this.editor.state);
				const inner = tableAt(this.editor.state);
				if (!columns || inner?.tableStart !== columns.pos + 1) return parent.Tab?.(props) ?? false;
				return this.editor.commands.goToNextCell() || leaveColumns(this.editor);
			}
		};
	},

	addProseMirrorPlugins() {
		return [
			// Cells pasted into columns are a table in the column, not more columns; the same for
			// cells that would make a third column of properties.
			new Plugin({
				props: {
					handlePaste(view, _event, slice) {
						const inner = tableAt(view.state);
						const columns = columnsAt(view.state);
						const properties = propertiesAt(view.state);
						if (!inner || (!properties && inner.tableStart !== (columns?.pos ?? -2) + 1))
							return false;
						const table = tableIn(slice);
						if (!table) return false;
						if (properties && inner.left + widthOf(table) <= 2) return false;
						view.dispatch(
							view.state.tr.replaceSelection(table).scrollIntoView().setMeta('uiEvent', 'paste')
						);
						return true;
					}
				}
			}),
			...(this.parent?.() ?? [])
		];
	}
});

/** Pasted tables, whole; null when the slice has none. Columns among them become text one after another. */
function tableIn(slice: Slice): Slice | null {
	let found = false;
	slice.content.descendants((node) => {
		if (node.type.spec.tableRole) found = true;
		return !found;
	});
	const first = slice.content.firstChild;
	if (!found || !first) return null;
	const role = first.type.spec.tableRole;
	if (role !== 'row' && role !== 'cell' && role !== 'header_cell')
		return new Slice(slice.content, 0, 0);
	const { table, tableRow } = first.type.schema.nodes;
	const rows = role === 'row' ? slice.content : tableRow!.create(null, slice.content);
	return new Slice(Fragment.from(table!.create(null, rows)), 0, 0);
}

/** The number of columns of the first table in a slice. */
function widthOf(slice: Slice): number {
	let width = 0;
	slice.content.descendants((node) => {
		if (!width && node.type.spec.tableRole === 'table') width = TableMap.get(node).width;
		return !width;
	});
	return width;
}

function withoutCaption(table: globalThis.Node): HTMLElement {
	const copy = table.cloneNode(true) as HTMLElement;
	copy.querySelector(':scope > caption')?.remove();
	return copy;
}

class SizedTableView implements NodeView {
	dom = document.createElement('table');
	contentDOM = document.createElement('tbody');
	#caption = document.createElement('caption');
	#cols = document.createElement('colgroup');
	#node: Node;

	constructor(node: Node, attributes: Record<string, unknown>) {
		this.#node = node;
		for (const [name, value] of Object.entries(attributes))
			if (value !== null && value !== undefined) this.dom.setAttribute(name, String(value));
		this.#caption.contentEditable = 'false';
		this.dom.append(this.#cols, this.contentDOM);
		this.#draw(sharesOf(node));
	}

	#draw(shares: number[] | null) {
		const caption = tableCaptionOf(this.#node);
		this.#caption.textContent = caption;
		if (caption) this.dom.prepend(this.#caption);
		else this.#caption.remove();
		const { class: kind, ...layout } = layoutAttributes(this.#node);
		for (const name of [COLUMNS, PROPERTIES]) this.dom.classList.toggle(name, kind === name);
		for (const name of ['data-layout', 'role'])
			if (layout[name]) this.dom.setAttribute(name, layout[name]);
			else this.dom.removeAttribute(name);
		this.dom.classList.toggle(SIZED, shares !== null);
		this.#cols.replaceChildren(
			...(shares ?? []).map((s) => {
				const col = document.createElement('col');
				col.style.width = `${s}%`;
				return col;
			})
		);
	}

	update(node: Node) {
		// An attribute of the table itself (an app's own) is drawn by a new view.
		if (node.type !== this.#node.type) return false;
		if (JSON.stringify(node.attrs) !== JSON.stringify(this.#node.attrs)) return false;
		this.#node = node;
		this.#draw(sharesOf(node));
		return true;
	}

	ignoreMutation(mutation: { type: string; target: globalThis.Node }) {
		return mutation.type !== 'selection' && !this.contentDOM.contains(mutation.target);
	}
}

/** Show other widths while an edge is dragged; the next change of the text draws the real ones. */
export function previewShares(table: HTMLElement, shares: readonly number[]): void {
	const cols = table.querySelector(':scope > colgroup');
	if (!cols) return;
	table.classList.add(SIZED);
	while (cols.childElementCount < shares.length) cols.append(document.createElement('col'));
	shares.forEach((s, i) => ((cols.children[i] as HTMLElement).style.width = `${s}%`));
}

/** The table around the cursor or the selected cells. */
export const tableAt = (state: EditorState): TableRect | null =>
	isInTable(state) ? selectedRect(state) : null;

export function tableElement(view: EditorView, rect: TableRect): HTMLTableElement | null {
	const dom = view.nodeDOM(rect.tableStart - 1);
	return dom instanceof HTMLTableElement ? dom : null;
}

/** The shares, or what the browser made of a table without widths. */
export function shownShares(view: EditorView, rect: TableRect): number[] {
	const stored = sharesOf(rect.table);
	if (stored) return stored;
	const { map, table, tableStart } = rect;
	const widths = Array.from({ length: map.width }, (_, column) => {
		for (let row = 0; row < map.height; row++) {
			const pos = map.map[row * map.width + column]!;
			if ((table.nodeAt(pos)?.attrs.colspan ?? 1) !== 1) continue;
			const cell = view.nodeDOM(tableStart + pos);
			return cell instanceof HTMLElement ? cell.getBoundingClientRect().width : 0;
		}
		return 0;
	});
	const known = widths.filter((w) => w > 0);
	const average = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
	const all = widths.map((w) => w || average);
	const total = all.reduce((a, b) => a + b, 0);
	return all.map((w) => (w / total) * 100);
}

/** Write the widths into every cell; one step back for undo. */
export function setShares(
	tr: Transaction,
	rect: Pick<TableRect, 'table' | 'tableStart'>,
	shares: number[]
) {
	const map = TableMap.get(rect.table);
	const widths = storedWidths(shares);
	for (const pos of new Set(map.map)) {
		const { left, right } = map.findCell(pos);
		const own = rect.table.nodeAt(pos)!.attrs.colwidth as number[] | null;
		const next = widths.slice(left, right);
		if (JSON.stringify(own) !== JSON.stringify(next))
			tr.setNodeAttribute(rect.tableStart + pos, 'colwidth', next);
	}
	return tr;
}

/** Select the row or the column of the current cell. */
export function selectLine(editor: Editor, line: 'row' | 'column'): void {
	const rect = tableAt(editor.state);
	if (!rect) return;
	const $cell = editor.state.doc.resolve(
		rect.tableStart + rect.map.map[rect.top * rect.map.width + rect.left]!
	);
	const selection =
		line === 'row' ? CellSelection.rowSelection($cell) : CellSelection.colSelection($cell);
	editor.view.dispatch(editor.state.tr.setSelection(selection));
	editor.view.focus();
}

const isHeader = (table: Node, pos: number) =>
	table.nodeAt(pos)?.type.spec.tableRole === 'header_cell';

/** Whether the first row and the first column are headers. */
export function headersOf({ map, table }: TableRect): { row: boolean; column: boolean } {
	const row = Array.from({ length: map.width }, (_, x) => map.map[x]!);
	const column = Array.from({ length: map.height }, (_, y) => map.map[y * map.width]!);
	return {
		row: row.every((pos) => isHeader(table, pos)),
		column: column.every((pos) => isHeader(table, pos))
	};
}

/**
 * Give each pasted cell the widths of the columns it covers. A page and Excel have
 * them in <col>, and tiptap finds a cell's <col> by counting cells, which is wrong
 * behind a merged one.
 */
export function pastedTables(html: string): string {
	if (!/<table/i.test(html)) return html;
	const doc = new DOMParser().parseFromString(html, 'text/html');
	for (const table of doc.querySelectorAll('table')) {
		const cols = [...table.querySelectorAll(':scope > colgroup > col')].flatMap((col) => {
			const width = Number.parseFloat(col.getAttribute('width') ?? '') || 0;
			return Array<number>(Math.max(1, Math.min(100, Number(col.getAttribute('span')) || 1))).fill(
				width
			);
		});
		const known = cols.length > 0 && cols.every((w) => w > 0);
		const taken: boolean[][] = [];
		[...table.rows].forEach((row, y) => {
			let x = 0;
			for (const cell of row.cells) {
				while (taken[y]?.[x]) x++;
				for (let dy = 0; dy < cell.rowSpan; dy++)
					for (let dx = 0; dx < cell.colSpan; dx++) (taken[y + dy] ??= [])[x + dx] = true;
				if (known && !cell.hasAttribute('colwidth')) {
					const own = cols.slice(x, x + cell.colSpan).map(Math.round);
					if (own.length === cell.colSpan) cell.setAttribute('colwidth', own.join(','));
				}
				x += cell.colSpan;
			}
		});
		table.querySelectorAll(':scope > colgroup').forEach((group) => group.remove());
	}
	// Excel marks what was selected with comments; the parser of the editor ignores them.
	return doc.documentElement.outerHTML;
}
