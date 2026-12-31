import { Extension, type Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';

// Alignment of a paragraph or a heading: `textAlign` is 'center', 'right' or null
// (left). A cell can bring an alignment of its own from a pasted table (`align`);
// the paragraph's goes before it.

export type TextAlign = 'left' | 'center' | 'right';
const ALIGNED = ['paragraph', 'heading'];
const CELLS = ['tableCell', 'tableHeader'];

declare module '@tiptap/core' {
	interface Commands<ReturnType> {
		textAlign: {
			/** Align every selected paragraph and heading. */
			setTextAlign: (align: TextAlign) => ReturnType;
		};
	}
}

const stored = (value: unknown): TextAlign | null =>
	value === 'center' || value === 'right' ? value : null;

/**
 * From another page the alignment stays behind, except in a table, where it belongs
 * to the numbers. The editor's own text carries it under a name of its own.
 */
function parseAlign(el: HTMLElement): TextAlign | null {
	const own = el.getAttribute('data-text-align');
	if (own) return stored(own);
	if (!el.closest('td, th')) return null;
	return stored((el.style.textAlign || el.getAttribute('align') || '').toLowerCase());
}

type Found = { node: Node; pos: number; cell: { node: Node; pos: number } | null };

function selected(state: EditorState): Found[] {
	const found: Found[] = [];
	// Several ranges: the selected cells of a table.
	for (const { $from, $to } of state.selection.ranges) {
		state.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
			if (!ALIGNED.includes(node.type.name)) return;
			const $pos = state.doc.resolve(pos);
			let cell: Found['cell'] = null;
			for (let depth = $pos.depth; depth > 0 && !cell; depth--)
				if (CELLS.includes($pos.node(depth).type.name))
					cell = { node: $pos.node(depth), pos: $pos.before(depth) };
			found.push({ node, pos, cell });
		});
	}
	return found;
}

/** The alignment that all selected paragraphs have, or null. */
export function currentAlign(state: EditorState): TextAlign | null {
	const all = new Set(
		selected(state).map(
			({ node, cell }) => (node.attrs.textAlign ?? cell?.node.attrs.align ?? 'left') as TextAlign
		)
	);
	return all.size === 1 ? [...all][0]! : null;
}

function align(tr: Transaction, state: EditorState, value: TextAlign): boolean {
	const found = selected(state);
	for (const { cell } of found) {
		if (!cell?.node.attrs.align) continue;
		// The cell's own alignment goes down to its paragraphs, so that each can have its own.
		cell.node.descendants((node, offset) => {
			if (ALIGNED.includes(node.type.name) && !node.attrs.textAlign)
				tr.setNodeAttribute(cell.pos + 1 + offset, 'textAlign', stored(cell.node.attrs.align));
		});
		tr.setNodeAttribute(cell.pos, 'align', null);
	}
	for (const { pos } of found)
		if (tr.doc.nodeAt(pos)!.attrs.textAlign !== stored(value))
			tr.setNodeAttribute(pos, 'textAlign', stored(value));
	return found.length > 0;
}

export const TextAlignment = Extension.create({
	name: 'textAlignment',
	addGlobalAttributes: () => [
		{
			types: ALIGNED,
			attributes: {
				textAlign: {
					default: null,
					// Enter keeps it: the next line of a column of numbers stands as this one.
					keepOnSplit: true,
					parseHTML: parseAlign,
					renderHTML: ({ textAlign }) =>
						stored(textAlign)
							? { 'data-text-align': textAlign, style: `text-align: ${textAlign}` }
							: {}
				}
			}
		}
	],
	addCommands: () => ({
		setTextAlign:
			(value: TextAlign) =>
			({ state, tr, dispatch }) =>
				dispatch ? align(tr, state, value) : selected(state).length > 0
	}),
	addKeyboardShortcuts() {
		const run = (value: TextAlign) => () =>
			(this.options as { allowed?: (editor: Editor) => boolean }).allowed?.(this.editor) ===
				false || this.editor.commands.setTextAlign(value);
		return {
			'Mod-Shift-l': run('left'),
			'Mod-Shift-e': run('center'),
			'Mod-Shift-r': run('right')
		};
	},
	addOptions: () => ({ allowed: undefined as ((editor: Editor) => boolean) | undefined })
});

/** Attributes that came later than the texts that are stored: `null` is not written. */
const LATER = ['textAlign', 'caption', 'decorative', 'place', 'layout', 'refId'];

/**
 * The document without `textAlign: null`, which the editor gives to every paragraph, and
 * the same for the words of a picture: a text that does not use them is stored as it was
 * before they existed.
 */
export function withoutDefaults<T>(value: T): T {
	if (Array.isArray(value)) return value.map(withoutDefaults) as T;
	if (!value || typeof value !== 'object') return value;
	const { attrs, content, ...rest } = value as {
		attrs?: Record<string, unknown>;
		content?: unknown[];
	};
	const own = attrs && Object.entries(attrs).filter(([k, v]) => v !== null || !LATER.includes(k));
	return {
		...rest,
		...(own?.length ? { attrs: Object.fromEntries(own) } : {}),
		...(content ? { content: withoutDefaults(content) } : {})
	} as T;
}
