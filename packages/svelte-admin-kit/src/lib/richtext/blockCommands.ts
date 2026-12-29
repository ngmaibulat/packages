import { Extension, InputRule, type Editor, type SingleCommands } from '@tiptap/core';
import { NodeRange, type NodeType, type ResolvedPos } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { findWrapping, liftTarget } from '@tiptap/pm/transform';
import type { CalloutKind } from './callout.js';

// Repairs of tiptap's own list and frame commands. They replace the commands,
// not the buttons, so the toolbar, the "/" menu and the shortcuts agree.

/**
 * The editor always keeps an empty paragraph at the end, and Ctrl+A selects it
 * too. A command then no longer sees "one list is selected" and wraps everything
 * again. Shorten such a selection to end before that paragraph.
 */
export function dropTrailingParagraph(tr: Transaction): void {
	const { doc, selection } = tr;
	const last = doc.lastChild;
	if (!last || doc.childCount < 2 || last.type.name !== 'paragraph' || last.childCount > 0) return;
	const start = doc.content.size - last.nodeSize;
	if (selection.to <= start || selection.from >= start) return;
	tr.setSelection(TextSelection.between(doc.resolve(selection.from), doc.resolve(start)));
}

/**
 * Wrap the selected blocks, or the nearest larger group that may be wrapped. A
 * list item has to begin with a paragraph, so in a list that is the whole list.
 */
export function wrapNearest(
	tr: Transaction,
	type: NodeType,
	attrs: Record<string, unknown> | null,
	dispatch: boolean
): boolean {
	const { $from, $to } = tr.selection;
	const innermost = $from.blockRange($to);
	if (!innermost) return false;
	for (let depth = innermost.depth; depth >= 0; depth--) {
		const range = new NodeRange($from, $to, depth);
		const wrapping = findWrapping(range, type, attrs);
		if (!wrapping) continue;
		if (dispatch) tr.wrap(range, wrapping);
		return true;
	}
	return false;
}

function frameDepth($from: ResolvedPos, $to: ResolvedPos, type: NodeType): number {
	for (let depth = $from.sharedDepth($to.pos); depth > 0; depth--) {
		if ($from.node(depth).type === type) return depth;
	}
	return 0;
}

/** Remove the nearest frame of this type and leave its whole content in its place. */
export function unwrapNearest(tr: Transaction, type: NodeType, dispatch: boolean): boolean {
	const { $from, $to } = tr.selection;
	const depth = frameDepth($from, $to, type);
	if (!depth) return false;
	const range = new NodeRange(
		tr.doc.resolve($from.start(depth)),
		tr.doc.resolve($from.end(depth)),
		depth
	);
	const target = liftTarget(range);
	if (target === null) return false;
	if (dispatch) tr.lift(range, target);
	return true;
}

/** The depth of the nearest node of one of these types around the cursor, or 0. */
function depthOf($pos: ResolvedPos, names: readonly string[]): number {
	for (let depth = $pos.depth; depth > 0; depth--) {
		if (names.includes($pos.node(depth).type.name)) return depth;
	}
	return 0;
}

const ITEMS = ['listItem', 'taskItem'];
const CELLS = ['tableCell', 'tableHeader'];

/** Whether an "@", ":", "[[" or "/" menu is open: Tab then picks its entry. */
function menuIsOpen(state: EditorState): boolean {
	return state.plugins.some((plugin) => {
		const own = plugin.getState(state) as { active?: unknown; query?: unknown } | undefined;
		return own?.active === true && 'query' in own;
	});
}

/** The type of the list item around the cursor when it is inside a table cell. */
function itemInCell(state: EditorState): { name: string; nested: boolean } | null {
	const { $from } = state.selection;
	if ($from.parent.type.spec.code) return null;
	const item = depthOf($from, ITEMS);
	const cell = depthOf($from, CELLS);
	if (!cell || item < cell) return null;
	// item - 1 is its list; above that, another item when it is nested.
	return {
		name: $from.node(item).type.name,
		nested: ITEMS.includes($from.node(item - 2).type.name)
	};
}

/** Before the table's own Tab, which would always go to the next cell. */
export const ListKeysInCells = Extension.create({
	name: 'listKeysInCells',
	priority: 1000,
	addKeyboardShortcuts() {
		return {
			Tab: ({ editor }: { editor: Editor }) => {
				const item = itemInCell(editor.state);
				if (!item || menuIsOpen(editor.state)) return false;
				return editor.commands.sinkListItem(item.name);
			},
			'Shift-Tab': ({ editor }: { editor: Editor }) => {
				const item = itemInCell(editor.state);
				if (!item?.nested || menuIsOpen(editor.state)) return false;
				return editor.commands.liftListItem(item.name);
			}
		};
	}
});

/** Last in the order: its commands replace tiptap's, its keys run after all others. */
export const BlockCommands = Extension.create({
	name: 'blockCommands',
	priority: 1,

	addCommands() {
		// By name: the schema does not exist yet when the commands are collected.
		type Props = { tr: Transaction; dispatch?: unknown };
		type ListProps = { tr: Transaction; state: EditorState; commands: SingleCommands };
		const typeOf = (tr: Transaction, name: string) => tr.doc.type.schema.nodes[name]!;
		const wrap =
			(name: string, attrs: Record<string, unknown> | null = null) =>
			({ tr, dispatch }: Props) => {
				dropTrailingParagraph(tr);
				return wrapNearest(tr, typeOf(tr, name), attrs, Boolean(dispatch));
			};
		const unwrap =
			(name: string) =>
			({ tr, dispatch }: Props) =>
				unwrapNearest(tr, typeOf(tr, name), Boolean(dispatch));
		const toggleList =
			(list: string, item: string) =>
			({ tr, state, commands }: ListProps) => {
				dropTrailingParagraph(tr);
				// tiptap's `state` takes over the selection of `tr` only when its own
				// `tr` is read; toggleList reads the selection first.
				void state.tr;
				return commands.toggleList(list, item);
			};

		return {
			toggleBulletList: () => toggleList('bulletList', 'listItem'),
			toggleOrderedList: () => toggleList('orderedList', 'listItem'),
			toggleTaskList: () => toggleList('taskList', 'taskItem'),
			setBlockquote: () => wrap('blockquote'),
			unsetBlockquote: () => unwrap('blockquote'),
			toggleBlockquote: () => (props) => {
				dropTrailingParagraph(props.tr);
				const { $from, $to } = props.tr.selection;
				const framed = frameDepth($from, $to, typeOf(props.tr, 'blockquote')) > 0;
				return (framed ? unwrap : wrap)('blockquote')(props);
			},
			setCallout: (attributes?: { kind: CalloutKind }) => wrap('callout', attributes),
			unsetCallout: () => unwrap('callout')
		};
	},

	addKeyboardShortcuts() {
		// Tab in an item that cannot go deeper must not leave the editor.
		return {
			Tab: ({ editor }) => depthOf(editor.state.selection.$from, ITEMS) > 0
		};
	},

	addInputRules() {
		return [
			// "- " has already made a list, where tiptap's own rule for "[ ] "
			// cannot wrap. Only for the single item of a list: the rule would turn
			// all neighbours into tasks too.
			new InputRule({
				find: /^\[( |x|X)?\]\s$/,
				handler: ({ state, range, match }) => {
					const $from = state.doc.resolve(range.from);
					const { nodes } = state.schema;
					const depth = $from.depth - 1;
					if (depth < 2 || $from.parent.type !== nodes.paragraph) return null;
					const item = $from.node(depth);
					const list = $from.node(depth - 1);
					if (item.type !== nodes.listItem || $from.index(depth) !== 0) return null;
					if (list.type !== nodes.bulletList || list.childCount !== 1) return null;

					const { tr } = state;
					tr.delete(range.from, range.to);
					const listPos = $from.before(depth - 1);
					const checked = match[1]?.toLowerCase() === 'x';
					const content = tr.doc.nodeAt(listPos)!.firstChild!.content;
					tr.replaceWith(
						listPos,
						listPos + tr.doc.nodeAt(listPos)!.nodeSize,
						nodes.taskList!.create(null, nodes.taskItem!.create({ checked }, content))
					);
					tr.setSelection(TextSelection.create(tr.doc, range.from));
				}
			})
		];
	}
});
