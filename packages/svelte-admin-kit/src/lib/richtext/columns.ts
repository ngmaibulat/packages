import type { Editor } from '@tiptap/core';
import type { Node, Schema } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';

// Columns: text beside text. Stored as a table of one row with the attribute `layout`, so a
// program that does not know them shows a table and deletes nothing. A table that has the
// attribute and another shape (a second row, a merged cell) is an ordinary table.

/** The layouts, each with the shares of its columns in percent. */
export const COLUMN_LAYOUTS = {
	two: [50, 50],
	three: [100 / 3, 100 / 3, 100 / 3],
	'narrow-left': [100 / 3, 200 / 3],
	'narrow-right': [200 / 3, 100 / 3]
} as const;
export type ColumnLayout = keyof typeof COLUMN_LAYOUTS;
export const COLUMN_LAYOUT_NAMES = Object.keys(COLUMN_LAYOUTS) as ColumnLayout[];

export const isColumnLayout = (value: unknown): value is ColumnLayout =>
	typeof value === 'string' && Object.hasOwn(COLUMN_LAYOUTS, value);

type JsonNode = { type?: unknown; attrs?: Record<string, unknown> | null; content?: JsonNode[] };

/** The layout of a table in stored JSON; null for a table that is a table. */
export function columnLayout(table: JsonNode): ColumnLayout | null {
	const layout = table.attrs?.layout;
	const cells = table.content?.[0]?.content ?? [];
	return isColumnLayout(layout) &&
		table.content?.length === 1 &&
		cells.length === COLUMN_LAYOUTS[layout].length &&
		cells.every((c) => Number(c.attrs?.colspan ?? 1) === 1 && Number(c.attrs?.rowspan ?? 1) === 1)
		? layout
		: null;
}

/** The same for a node of the editor. */
export function layoutOf(table: Node): ColumnLayout | null {
	const { layout } = table.attrs;
	const row = table.firstChild;
	if (!isColumnLayout(layout) || table.childCount !== 1) return null;
	if (row!.childCount !== COLUMN_LAYOUTS[layout].length) return null;
	for (let i = 0; i < row!.childCount; i++) {
		const { colspan, rowspan } = row!.child(i).attrs;
		if (colspan !== 1 || rowspan !== 1) return null;
	}
	return layout;
}

type Found = { node: Node; pos: number; layout: ColumnLayout; column: number };

/** The columns around the cursor, however deep it is in them. */
export function columnsAt(state: EditorState): Found | null {
	const { $from } = state.selection;
	for (let depth = $from.depth; depth > 0; depth--) {
		const node = $from.node(depth);
		if (node.type.spec.tableRole !== 'table') continue;
		const layout = layoutOf(node);
		if (layout) return { node, pos: $from.before(depth), layout, column: $from.index(depth + 1) };
	}
	return null;
}

const cellOf = (schema: Schema, content?: Node['content']): Node =>
	schema.nodes.tableCell!.create(null, content?.size ? content : schema.nodes.paragraph!.create());

/** Whether columns can be put here: never into columns or a cell. */
export const canInsertColumns = ({ state }: Editor): boolean => {
	const { $from } = state.selection;
	for (let depth = $from.depth; depth > 0; depth--)
		if ($from.node(depth).type.spec.tableRole) return false;
	return true;
};

/** Empty columns at the cursor, which goes into the first one. */
export function insertColumns(editor: Editor, layout: ColumnLayout): boolean {
	if (!canInsertColumns(editor)) return false;
	const { schema } = editor.state;
	const cells = COLUMN_LAYOUTS[layout].map(() => cellOf(schema));
	const node = schema.nodes.table!.create({ layout }, schema.nodes.tableRow!.create(null, cells));
	return insertTableNode(editor, node, 2);
}

/** Put a table at the cursor, which goes `inside` positions behind its start, and a line below it. */
export function insertTableNode(editor: Editor, node: Node, inside: number): boolean {
	const { schema } = editor.state;
	return editor
		.chain()
		.focus()
		.command(({ tr, dispatch }) => {
			if (!dispatch) return true;
			const at = tr.selection.from;
			tr.replaceSelectionWith(node, false);
			let start = -1;
			tr.doc.nodesBetween(Math.max(0, at - 1), tr.doc.content.size, (n, pos) => {
				if (start < 0 && n === node) start = pos;
				return start < 0;
			});
			if (start >= 0) {
				// Nothing below: a person could not write there.
				const end = start + node.nodeSize;
				if (tr.doc.resolve(end).nodeAfter === null)
					tr.insert(end, schema.nodes.paragraph!.create());
				tr.setSelection(TextSelection.near(tr.doc.resolve(start + 1 + inside))).scrollIntoView();
			}
			return true;
		})
		.run();
}

/** Another layout. With fewer columns the text of the last one goes to the end of the one before it. */
export function setColumnLayout(editor: Editor, layout: ColumnLayout): boolean {
	const found = columnsAt(editor.state);
	if (!found) return false;
	const { node, pos } = found;
	const { schema, tr } = editor.state;
	const wanted = COLUMN_LAYOUTS[layout].length;
	const row = node.firstChild!;
	const rowEnd = pos + 1 + row.nodeSize - 1;
	if (row.childCount < wanted) {
		tr.insert(
			rowEnd,
			Array.from({ length: wanted - row.childCount }, () => cellOf(schema))
		);
	} else if (row.childCount > wanted) {
		const last = row.child(row.childCount - 1);
		const start = rowEnd - last.nodeSize;
		// Take the wall between the two cells away; an empty one leaves nothing behind.
		if (isBlank(last)) tr.delete(start, rowEnd);
		else tr.delete(start - 1, start + 1);
	}
	tr.setNodeAttribute(pos, 'layout', layout);
	editor.view.dispatch(tr.scrollIntoView());
	editor.view.focus();
	return true;
}

/** The cursor goes to the text below the columns. */
export function leaveColumns(editor: Editor): boolean {
	const found = columnsAt(editor.state);
	if (!found) return false;
	const { tr } = editor.state;
	const end = found.pos + found.node.nodeSize;
	const next = TextSelection.findFrom(tr.doc.resolve(end), 1, true);
	if (next) editor.view.dispatch(tr.setSelection(next).scrollIntoView());
	return true;
}

const isBlank = (cell: Node) =>
	cell.childCount === 1 && cell.firstChild!.isTextblock && !cell.firstChild!.content.size;

/** Take the columns away: their text stays, one after another. */
export function removeColumns(editor: Editor): boolean {
	const found = columnsAt(editor.state);
	if (!found) return false;
	const tr = unwrap(editor.state, found);
	editor.view.dispatch(tr.scrollIntoView());
	editor.view.focus();
	return true;
}

function unwrap(state: EditorState, { node, pos, column }: Found): Transaction {
	const { schema, tr } = state;
	const row = node.firstChild!;
	const blocks: Node[] = [];
	let cursor = pos + 1;
	let size = 0;
	for (let i = 0; i < row.childCount; i++) {
		const cell = row.child(i);
		if (i === column) cursor = pos + size + 1;
		if (isBlank(cell)) continue;
		cell.forEach((block) => {
			blocks.push(block);
			size += block.nodeSize;
		});
	}
	tr.replaceWith(
		pos,
		pos + node.nodeSize,
		blocks.length ? blocks : schema.nodes.paragraph!.create()
	);
	return tr.setSelection(
		TextSelection.near(tr.doc.resolve(Math.min(cursor, tr.doc.content.size)), 1)
	);
}
