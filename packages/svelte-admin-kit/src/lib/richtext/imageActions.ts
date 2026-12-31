import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { NodeSelection, type EditorState } from '@tiptap/pm/state';

// What can be done with a picture that is in the text.

export type SelectedImage = { node: Node; pos: number };

export function selectedImage({ selection }: EditorState): SelectedImage | null {
	return selection instanceof NodeSelection && selection.node.type.name === 'image'
		? { node: selection.node, pos: selection.from }
		: null;
}

/**
 * Change some attributes of the selected picture. One by one, so that somebody else's change of
 * another attribute stays, and the picture stays selected.
 */
export function changeImage(editor: Editor, attrs: Record<string, unknown>): boolean {
	const image = selectedImage(editor.state);
	if (!image) return false;
	const { tr } = editor.state;
	for (const [name, value] of Object.entries(attrs))
		if (image.node.attrs[name] !== value) tr.setNodeAttribute(image.pos, name, value);
	if (!tr.docChanged) return true;
	editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, image.pos)));
	return true;
}
