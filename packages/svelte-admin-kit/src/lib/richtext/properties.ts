import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { TextSelection, type EditorState } from '@tiptap/pm/state';
import { canInsertColumns, insertTableNode } from './columns.js';

// Properties: names and values of the document itself. Stored as a table of two columns with the
// attribute `layout`, so a program that does not know them shows a table and deletes nothing.
// A table that has the attribute and another shape is an ordinary table.

/** What `layout` of such a table holds. */
export const PROPERTIES_LAYOUT = 'properties';
/** The shares of the name and of the value, in percent. */
export const PROPERTY_SHARES = [30, 70] as const;

type JsonNode = { type?: unknown; attrs?: Record<string, unknown> | null; content?: JsonNode[] };

/** Whether a table in stored JSON is properties. */
export function isPropertiesTable(table: JsonNode): boolean {
	const rows = table.content ?? [];
	return (
		table.attrs?.layout === PROPERTIES_LAYOUT &&
		rows.length > 0 &&
		rows.every(
			({ content: cells = [] }) =>
				cells.length === 2 &&
				cells.every(
					(c) => Number(c.attrs?.colspan ?? 1) === 1 && Number(c.attrs?.rowspan ?? 1) === 1
				)
		)
	);
}

/** The same for a node of the editor. */
export function isProperties(table: Node): boolean {
	if (table.attrs.layout !== PROPERTIES_LAYOUT || !table.childCount) return false;
	for (let y = 0; y < table.childCount; y++) {
		const row = table.child(y);
		if (row.childCount !== 2) return false;
		for (let x = 0; x < 2; x++) {
			const { colspan, rowspan } = row.child(x).attrs;
			if (colspan !== 1 || rowspan !== 1) return false;
		}
	}
	return true;
}

type Found = { node: Node; pos: number; row: number; column: number };

/** The properties around the cursor; null inside a table that stands in one of their values. */
export function propertiesAt(state: EditorState): Found | null {
	const { $from } = state.selection;
	for (let depth = $from.depth; depth > 0; depth--) {
		const node = $from.node(depth);
		if (node.type.spec.tableRole !== 'table') continue;
		if (!isProperties(node)) return null;
		return {
			node,
			pos: $from.before(depth),
			row: $from.index(depth),
			column: $from.index(depth + 1)
		};
	}
	return null;
}

/** The names in the properties, as they are written. */
export const propertyNames = (table: Node): string[] =>
	Array.from({ length: table.childCount }, (_, y) =>
		table.child(y).firstChild!.textContent.replace(/\s+/g, ' ').trim()
	).filter(Boolean);

/** Whether properties can be put here: never into a table or into columns. */
export const canInsertProperties = canInsertColumns;

const rowOf = ({ state: { schema } }: Editor, name = ''): Node => {
	const { paragraph, tableHeader, tableCell, tableRow } = schema.nodes;
	return tableRow!.create(null, [
		tableHeader!.create(null, paragraph!.create(null, name ? schema.text(name) : undefined)),
		tableCell!.create(null, paragraph!.create())
	]);
};

/** Properties at the cursor, a row for each name; without names one empty row. */
export function insertProperties(editor: Editor, names: readonly string[] = []): boolean {
	if (!canInsertProperties(editor)) return false;
	const rows = (names.length ? names : ['']).map((name) => rowOf(editor, name));
	const table = editor.state.schema.nodes.table!;
	return insertTableNode(
		editor,
		table.create({ layout: PROPERTIES_LAYOUT }, rows),
		names.length ? 2 + rows[0]!.firstChild!.nodeSize : 2
	);
}

/** One more row below the current one. With a name the cursor goes to the value, else to the name. */
export function addProperty(editor: Editor, name = ''): boolean {
	const found = propertiesAt(editor.state);
	if (!found) return false;
	let at = found.pos + 1;
	for (let y = 0; y <= found.row; y++) at += found.node.child(y).nodeSize;
	const row = rowOf(editor, name);
	const tr = editor.state.tr.insert(at, row);
	const inside = at + 1 + (name ? row.firstChild!.nodeSize : 0);
	tr.setSelection(TextSelection.near(tr.doc.resolve(inside + 1)));
	editor.view.dispatch(tr.scrollIntoView());
	editor.view.focus();
	return true;
}
