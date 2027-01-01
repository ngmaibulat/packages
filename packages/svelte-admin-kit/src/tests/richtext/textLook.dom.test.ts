import { afterEach, describe, expect, it } from 'vitest';
import { Editor, Mark } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { buildRichtextExtensions } from '../../lib/richtext/extensions.js';
import { followImage, selectedImage } from '../../lib/richtext/imageActions.js';
import { withoutDefaults } from '../../lib/richtext/textAlign.js';

// 0.34.0: looks of letters, the place of a picture, another file for it.

const App = Mark.create({ name: 'app', renderHTML: () => ['ins', 0] });
const open: Editor[] = [];
function editorOf(content: unknown): Editor {
	const extensions = [...buildRichtextExtensions(), App];
	const editor = new Editor({ extensions, content: content as object });
	open.push(editor);
	return editor;
}
// An editor that stays open runs its timers after the page of the test is gone.
afterEach(() => open.splice(0).forEach((editor) => editor.destroy()));
const words = (text: string, ...marks: object[]) => ({ type: 'text', text, marks });
const p = (...content: object[]) => ({ type: 'doc', content: [{ type: 'paragraph', content }] });
const press = (e: Editor, key: string) =>
	e.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true }));
const marks = (e: Editor) =>
	(e.getJSON().content![0]!.content ?? []).map((n) => (n.marks ?? []).map((m) => m.type).sort());

describe('looks of letters', () => {
	it('is above or below the line, never both', () => {
		const e = editorOf(p(words('m2')));
		e.commands.setTextSelection({ from: 2, to: 3 });
		press(e, '.');
		expect(e.getHTML()).toBe('<p>m<sup>2</sup></p>');
		press(e, ',');
		expect(e.getHTML()).toBe('<p>m<sub>2</sub></p>');
		press(e, ',');
		expect(e.getHTML()).toBe('<p>m2</p>');
	});
	it('stores a colour as a name and takes no other', () => {
		const e = editorOf(p(words('a')));
		e.chain().selectAll().setTextColor('red').run();
		expect(e.getHTML()).toBe('<p><span data-tc="red" class="rt-tc rt-tc-red">a</span></p>');
		expect(editorOf(e.getHTML()).getJSON()).toEqual(e.getJSON());
		const other = editorOf(
			'<p><span data-tc="x;color:red">a</span><span style="color:red">b</span></p>'
		);
		expect(other.getHTML()).toBe('<p>ab</p>');
	});
	it('keeps the two from Word and from an editor that writes styles', () => {
		const e = editorOf('<p>m<sup>2</sup> <span style="vertical-align: super">3</span></p>');
		expect(e.getHTML()).toBe('<p>m<sup>2</sup> <sup>3</sup></p>');
	});
	it('clears every look, but no link and no mark of the app', () => {
		const link = { type: 'link', attrs: { href: 'https://a.b' } };
		const e = editorOf(
			p(
				words('a', { type: 'bold' }, { type: 'textColor', attrs: { color: 'blue' } }, link),
				words('b', { type: 'superscript' }, { type: 'highlight' }, { type: 'app' })
			)
		);
		e.commands.selectAll();
		press(e, '\\');
		expect(marks(e)).toEqual([['link'], ['app']]);
	});
	it('ends for what is typed next when nothing is selected', () => {
		const e = editorOf(p(words('a', { type: 'bold' })));
		e.commands.setTextSelection(2);
		press(e, '\\');
		e.view.dispatch(e.state.tr.insertText('b'));
		expect(marks(e)).toEqual([['bold'], []]);
	});
});

describe('a picture', () => {
	const picture = (attrs: object) => ({
		type: 'doc',
		content: [{ type: 'image', attrs: { src: '/a.png', ...attrs } }]
	});
	it('has its place in the HTML, and the usual one is not stored', () => {
		const e = editorOf(picture({ place: 'beside-left', caption: 'C' }));
		expect(e.getHTML()).toContain('<figure class="rt-figure" data-place="beside-left"><img src');
		expect(editorOf(e.getHTML()).getJSON()).toEqual(e.getJSON());
		const bare = editorOf(picture({ place: 'center' }));
		expect(bare.getHTML()).toBe('<img src="/a.png" data-place="center">');
		expect(editorOf(bare.getHTML()).getJSON()).toEqual(bare.getJSON());
		const left = editorOf(picture({ place: 'left"onx' }));
		expect(left.getHTML()).toBe('<img src="/a.png">');
		expect(withoutDefaults(editorOf(picture({})).getJSON()).content![0]!.attrs).not.toHaveProperty(
			'place'
		);
	});
	it('gets its new file where it stands by then', () => {
		const e = editorOf({
			type: 'doc',
			content: [
				{ type: 'paragraph' },
				...['1', '2'].map((caption) => ({ type: 'image', attrs: { src: '/a.png', caption } }))
			]
		});
		e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc, 3)));
		const later = followImage(e, selectedImage(e.state)!);
		e.commands.insertContentAt(1, 'typed meanwhile');
		expect(later.change({ src: '/b.png' })).toBe(true);
		expect(
			e
				.getJSON()
				.content!.slice(1, 3)
				.map((n) => [n.attrs!.src, n.attrs!.caption])
		).toEqual([
			['/a.png', '1'],
			['/b.png', '2']
		]);
		e.commands.clearContent();
		expect(later.change({ src: '/c.png' })).toBe(false);
		later.stop();
	});
});
