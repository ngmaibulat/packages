import { CodeBlock, type CodeBlockOptions } from '@tiptap/extension-code-block';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

// Blocks of code. The kit has no list of languages and no highlighter of its own: the app passes
// both, so that the editor and the page of the app show the same colours.

export type CodeLanguage = { id: string; label: string };
/** A piece of the code, from-to in characters, with the classes that colour it. */
export type CodeToken = { from: number; to: number; class: string };
export type CodeHighlighter = (code: string, language: string) => readonly CodeToken[];

/** A longer block stays without colours in the editor: each key would colour it again. */
export const CODE_COLOR_MAX = 20_000;

const key = new PluginKey<DecorationSet>('rtCodeColors');

function colorsOf(highlight: CodeHighlighter, node: Node, pos: number): Decoration[] {
	const language = node.attrs.language as string | null;
	if (!language || node.content.size > CODE_COLOR_MAX) return [];
	// A leaf in the code (somebody's mention) counts as one character, as in the document.
	const code = node.textBetween(0, node.content.size, undefined, '\ufffc');
	let tokens: readonly CodeToken[];
	try {
		tokens = highlight(code, language);
	} catch {
		return [];
	}
	return tokens
		.filter((t) => t.from >= 0 && t.to <= code.length && t.from < t.to)
		.map((t) => Decoration.inline(pos + 1 + t.from, pos + 1 + t.to, { class: t.class }));
}

/** Colours are decorations: the text and the marks of comments in it are not touched. */
function colorPlugin(highlight: CodeHighlighter): Plugin {
	const all = (doc: Node) => {
		const found: Decoration[] = [];
		doc.descendants((node, pos) => {
			if (node.type.spec.code) found.push(...colorsOf(highlight, node, pos));
			return !node.isTextblock;
		});
		return DecorationSet.create(doc, found);
	};
	return new Plugin<DecorationSet>({
		key,
		state: {
			init: (_, state) => all(state.doc),
			apply(tr, set) {
				if (!tr.docChanged) return set;
				let next = set.map(tr.mapping, tr.doc);
				// Only the blocks that changed are read again.
				const before = new Set<Node>();
				tr.before.descendants((node) => {
					if (node.type.spec.code) before.add(node);
					return !node.isTextblock;
				});
				tr.doc.descendants((node, pos) => {
					if (node.type.spec.code && !before.has(node)) {
						next = next.remove(next.find(pos, pos + node.nodeSize));
						next = next.add(tr.doc, colorsOf(highlight, node, pos));
					}
					return !node.isTextblock;
				});
				return next;
			}
		},
		props: { decorations: (state: EditorState) => key.getState(state) }
	});
}

// Its Tab before that of a list item (100), or code inside an item could not be
// indented. Below the paragraph (1000): the first node of the schema is what a
// new block becomes.
export const ColoredCodeBlock = CodeBlock.extend<
	CodeBlockOptions & { highlight: CodeHighlighter | null }
>({
	priority: 150,
	addOptions() {
		return { ...this.parent!(), highlight: null };
	},
	addProseMirrorPlugins() {
		const { highlight } = this.options;
		return [...(this.parent?.() ?? []), ...(highlight ? [colorPlugin(highlight)] : [])];
	}
});

export type SelectedCode = { pos: number; language: string | null };

/** The block of code around the cursor. */
export function codeAt({ selection }: EditorState): SelectedCode | null {
	const { $from } = selection;
	const { parent } = $from;
	return parent.type.spec.code && $from.sameParent(selection.$to)
		? { pos: $from.before(), language: (parent.attrs.language as string | null) || null }
		: null;
}
