import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { NodeSelection, type EditorState, type Transaction } from '@tiptap/pm/state';

// What can be done with a picture that is in the text.

export type SelectedImage = { node: Node; pos: number };

export function selectedImage({ selection }: EditorState): SelectedImage | null {
	return selection instanceof NodeSelection && selection.node.type.name === 'image'
		? { node: selection.node, pos: selection.from }
		: null;
}

function change(
	editor: Editor,
	image: SelectedImage,
	attrs: Record<string, unknown>,
	select: boolean
): void {
	const { tr } = editor.state;
	for (const [name, value] of Object.entries(attrs))
		if (image.node.attrs[name] !== value) tr.setNodeAttribute(image.pos, name, value);
	if (!tr.docChanged) return;
	editor.view.dispatch(select ? tr.setSelection(NodeSelection.create(tr.doc, image.pos)) : tr);
}

/**
 * Change some attributes of the selected picture. One by one, so that somebody else's change of
 * another attribute stays, and the picture stays selected.
 */
export function changeImage(editor: Editor, attrs: Record<string, unknown>): boolean {
	const image = selectedImage(editor.state);
	if (image) change(editor, image, attrs, true);
	return image !== null;
}

/**
 * The selected picture, for a change that comes later: while a file is on its way, people write.
 * `change` is false when the picture is no longer in the text.
 */
export function followImage(editor: Editor, image: SelectedImage) {
	const src = image.node.attrs.src as string;
	let { pos } = image;
	const follow = ({ transaction }: { transaction: Transaction }) =>
		(pos = transaction.mapping.map(pos));
	editor.on('transaction', follow);
	return {
		change(attrs: Record<string, unknown>): boolean {
			if (editor.isDestroyed) return false;
			// Another person's change can replace the text around it: then the nearest one is it.
			let found: SelectedImage | null = null;
			editor.state.doc.descendants((node, at) => {
				if (node.type.name !== 'image' || node.attrs.src !== src) return;
				if (!found || Math.abs(at - pos) < Math.abs(found.pos - pos)) found = { node, pos: at };
			});
			if (!found) return false;
			const own = selectedImage(editor.state)?.pos === (found as SelectedImage).pos;
			change(editor, found, attrs, own);
			return true;
		},
		stop: () => void editor.off('transaction', follow)
	};
}
