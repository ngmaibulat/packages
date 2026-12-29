import type { Editor } from '@tiptap/core';
import { normalizeLinkHref } from './linkHref.js';

// What the toolbar and the "/" menu both do. Client only.

/**
 * Turn the selected blocks into a collapsible section and open it: closed, the
 * text would vanish at the moment the button is pressed. Whether a section is
 * open is not stored, so this goes through its button.
 */
export function insertDetails(editor: Editor): void {
	if (!editor.chain().focus().setDetails().run()) return;
	const { $from } = editor.state.selection;
	for (let depth = $from.depth; depth > 0; depth--) {
		if ($from.node(depth).type.name !== 'details') continue;
		const dom = editor.view.nodeDOM($from.before(depth));
		if (dom instanceof HTMLElement && !dom.classList.contains('is-open')) {
			dom.querySelector<HTMLButtonElement>(':scope > button')?.click();
		}
		return;
	}
}

/**
 * Link the selected text, or insert the address itself when nothing is selected.
 * False when `input` is not an address.
 */
export function insertLink(editor: Editor, input: string): boolean {
	const href = normalizeLinkHref(input);
	if (!href) return false;
	const { selection, schema } = editor.state;
	const link = schema.marks.link;
	if (!link || !selection.$from.parent.type.allowsMarkType(link)) return true;
	const chain = editor.chain().focus();
	if (!selection.empty) {
		chain.setLink({ href }).run();
		return true;
	}
	chain
		.insertContent({
			type: 'text',
			text: input.trim(),
			marks: [{ type: 'link', attrs: { href } }]
		})
		// The next typed word is not part of the link.
		.unsetMark('link')
		.setMeta('preventAutolink', true)
		.run();
	return true;
}
