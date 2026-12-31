import { Editor, generateHTML, generateJSON, type JSONContent } from '@tiptap/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { codeAt } from '../../lib/richtext/code.js';
import {
	columnLayout,
	columnsAt,
	insertColumns,
	removeColumns,
	setColumnLayout
} from '../../lib/richtext/columns.js';
import { buildRichtextExtensions } from '../../lib/richtext/extensions.js';
import { markdownList, pastedChecklists } from '../../lib/richtext/pasteLists.js';
import { withoutDefaults } from '../../lib/richtext/textAlign.js';

let editor: Editor;
afterEach(() => {
	editor?.destroy();
	document.body.replaceChildren();
});

const text = (value: string): JSONContent => ({ type: 'text', text: value });
const p = (value = ''): JSONContent => ({
	type: 'paragraph',
	...(value && { content: [text(value)] })
});
const cell = (...content: JSONContent[]): JSONContent => ({ type: 'tableCell', content });
const columns = (layout: string, ...cells: JSONContent[]): JSONContent => ({
	type: 'table',
	attrs: { layout },
	content: [{ type: 'tableRow', content: cells }]
});
const code = (value: string, language: string | null = null): JSONContent => ({
	type: 'codeBlock',
	attrs: { language },
	content: [text(value)]
});

const HIGHLIGHT = (value: string) =>
	[...value.matchAll(/\bif\b/g)].map((m) => ({
		from: m.index,
		to: m.index + 2,
		class: 'hljs-keyword'
	}));

function open(...content: JSONContent[]): Editor {
	editor = new Editor({
		element: document.body.appendChild(document.createElement('div')),
		extensions: buildRichtextExtensions({ codeHighlighter: HIGHLIGHT }),
		content: { type: 'doc', content }
	});
	return editor;
}
function cursorIn(value: string) {
	let at = -1;
	editor.state.doc.descendants((node, pos) => {
		if (node.isText && node.text!.includes(value)) at = pos + node.text!.indexOf(value) + 1;
	});
	expect(at).toBeGreaterThan(-1);
	editor.commands.setTextSelection(at);
}
/** The document as nested names: `ul(li(p"a"))`. */
function shape(nodes: JSONContent[] = editor.getJSON().content ?? []): string {
	const SHORT: Record<string, string> = {
		paragraph: 'p',
		bulletList: 'ul',
		orderedList: 'ol',
		listItem: 'li',
		taskList: 'tl',
		taskItem: 'ti',
		tableRow: 'tr',
		tableCell: 'td'
	};
	return nodes
		.map((node) => {
			if (node.type === 'text') return JSON.stringify(node.text);
			const inner = node.content ? `(${shape(node.content)})` : '';
			const more = node.attrs?.checked ? '+' : node.attrs?.layout ? `:${node.attrs.layout}` : '';
			return `${SHORT[node.type!] ?? node.type}${more}${inner}`;
		})
		.join(' ');
}
const tab = () =>
	editor.view.someProp('handleKeyDown', (f) =>
		f(editor.view, new KeyboardEvent('keydown', { key: 'Tab' }))
	);
// jsdom has no clipboard; the editor only hands the event on.
vi.stubGlobal('ClipboardEvent', class extends Event {});
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
/** A paste as the browser reports it; `pasteText` of the editor is the one with Shift. */
function paste(data: Record<string, string>) {
	const event = new Event('paste', { bubbles: true, cancelable: true });
	Object.assign(event, {
		clipboardData: {
			types: Object.keys(data),
			files: [],
			getData: (type: string) => data[type] ?? ''
		}
	});
	editor.view.dom.dispatchEvent(event);
}

describe('columns', () => {
	const two = () => columns('two', cell(p('a')), cell(p('b')));

	it('are put at an empty line, with the cursor in the first and a line below', () => {
		open(p());
		expect(insertColumns(editor, 'narrow-left')).toBe(true);
		expect(shape()).toBe('table:narrow-left(tr(td(p) td(p))) p');
		expect(columnsAt(editor.state)?.column).toBe(0);
		editor.commands.insertContent('x');
		expect(shape()).toBe('table:narrow-left(tr(td(p("x")) td(p))) p');
	});
	it('are not put into columns or into a cell', () => {
		open(two());
		cursorIn('a');
		expect(insertColumns(editor, 'two')).toBe(false);
	});
	it('change their layout; the text of a column that goes away stays', () => {
		open(two());
		cursorIn('b');
		setColumnLayout(editor, 'three');
		expect(shape()).toBe('table:three(tr(td(p("a")) td(p("b")) td(p))) p');
		setColumnLayout(editor, 'narrow-right');
		expect(shape()).toBe('table:narrow-right(tr(td(p("a")) td(p("b")))) p');
		setColumnLayout(editor, 'three');
		editor.commands.insertContentAt(editor.state.doc.content.size - 6, 'c');
		setColumnLayout(editor, 'two');
		expect(shape()).toBe('table:two(tr(td(p("a")) td(p("b") p("c")))) p');
	});
	it('go away and leave their text, the cursor where it was', () => {
		open(columns('three', cell(p('a')), cell(p()), cell(p('b'))), p('after'));
		cursorIn('b');
		removeColumns(editor);
		expect(shape()).toBe('p("a") p("b") p("after")');
		expect(editor.state.selection.$from.parent.textContent).toBe('b');
	});
	it('go away when they are empty', () => {
		open(columns('two', cell(p()), cell(p())));
		editor.commands.setTextSelection(3);
		removeColumns(editor);
		expect(shape()).toBe('p p');
	});
	it('get no second row from Tab', () => {
		open(two(), p('end'));
		cursorIn('b');
		tab();
		expect(shape()).toBe('table:two(tr(td(p("a")) td(p("b")))) p("end")');
		// Out of the last column, into the text below.
		expect(editor.state.selection.$from.parent.textContent).toBe('end');
		cursorIn('a');
		tab();
		expect(columnsAt(editor.state)?.column).toBe(1);
	});
	it('still give a row to a table inside a column', () => {
		const inner = { type: 'table', content: [{ type: 'tableRow', content: [cell(p('x'))] }] };
		open(columns('two', cell(inner), cell(p('b'))));
		cursorIn('x');
		expect(columnsAt(editor.state)?.layout).toBe('two');
		tab();
		expect(shape()).toContain('table(tr(td(p("x"))) tr(td(p)))');
	});
	it('are drawn as text, in the editor and on a page', () => {
		open(two());
		const table = editor.view.dom.querySelector('table')!;
		expect([
			[...table.classList].sort().join(' '),
			table.getAttribute('role'),
			table.dataset.layout
		]).toEqual(['rt-columns rt-table-sized', 'presentation', 'two']);
		const html = generateHTML(editor.getJSON(), buildRichtextExtensions());
		expect(html).toContain('class="rt-table-sized rt-columns"');
		expect(html).toContain('role="presentation"');
		expect(html).toContain('width: 50%');
		const back = generateJSON(html, buildRichtextExtensions());
		expect(back.content[0].attrs.layout).toBe('two');
	});
	it('with a second row are a table', () => {
		const row = { type: 'tableRow', content: [cell(p('a')), cell(p('b'))] };
		const odd = { type: 'table', attrs: { layout: 'two' }, content: [row, row] };
		expect(columnLayout(odd)).toBeNull();
		expect(columnLayout(two())).toBe('two');
		open(odd);
		expect(editor.view.dom.querySelector('table')!.className).toBe('');
	});
	it('take pasted cells as a table in the column', () => {
		open(columns('two', cell(p()), cell(p('b'))));
		editor.commands.setTextSelection(4);
		editor.view.pasteHTML(
			'<table><tr><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td></tr></table>'
		);
		expect(shape()).toBe(
			'table:two(tr(td(table(tr(td(p("1")) td(p("2"))) tr(td(p("3")) td(p("4"))))) td(p("b")))) p'
		);
	});
});

describe('a caption and an id', () => {
	const table = (attrs?: object): JSONContent => ({
		type: 'table',
		...(attrs && { attrs }),
		content: [{ type: 'tableRow', content: [cell(p('a')), cell(p('b'))] }]
	});
	it('are drawn and read again, and are not text of a cell', () => {
		const json = { type: 'doc', content: [table({ caption: 'Ports & <hosts>', refId: 'r1' })] };
		const html = generateHTML(json, buildRichtextExtensions());
		expect(html).toContain('<caption>Ports &amp; &lt;hosts&gt;</caption>');
		const back = generateJSON(html, buildRichtextExtensions()).content[0];
		expect([back.attrs.caption, back.attrs.refId]).toEqual(['Ports & <hosts>', 'r1']);
		expect(JSON.stringify(back.content)).not.toContain('Ports');
	});
	it('are drawn in the editor and change there', () => {
		open(table({ caption: 'One' }));
		const words = () => editor.view.dom.querySelector('caption')?.textContent;
		expect(words()).toBe('One');
		editor.view.dispatch(editor.state.tr.setNodeAttribute(0, 'caption', 'Two'));
		expect(words()).toBe('Two');
		editor.view.dispatch(editor.state.tr.setNodeAttribute(0, 'caption', null));
		expect(words()).toBeUndefined();
	});
	it('of a picture survives HTML, with a caption and without', () => {
		for (const caption of ['Words', null]) {
			const image = { type: 'image', attrs: { src: '/a.png', caption, refId: 'pic-1' } };
			const html = generateHTML({ type: 'doc', content: [image] }, buildRichtextExtensions());
			const back = generateJSON(html, buildRichtextExtensions()).content[0].attrs;
			expect([back.caption, back.refId]).toEqual([caption, 'pic-1']);
		}
	});
	it('refuses an id that could be something else', () => {
		const html = '<table data-ref-id="a b&quot;"><tr><td>x</td></tr></table>';
		expect(generateJSON(html, buildRichtextExtensions()).content[0].attrs.refId).toBeNull();
	});
	it('are not stored where nobody set them', () => {
		open(table(), { type: 'image', attrs: { src: '/a.png' } });
		const stored = JSON.stringify(withoutDefaults(editor.getJSON()));
		expect(stored).not.toMatch(/caption|layout|refId/);
		const html = generateHTML(editor.getJSON(), buildRichtextExtensions());
		expect(html).not.toMatch(/caption|layout|ref-id|rt-columns/);
	});
});

describe('code', () => {
	const colored = () =>
		[...editor.view.dom.querySelectorAll('.hljs-keyword')].map((el) => el.textContent);
	it('has colours that are not in the text', () => {
		open(code('if a', 'bash'), code('if b'));
		expect(colored()).toEqual(['if']);
		expect(JSON.stringify(editor.getJSON())).not.toContain('hljs');
	});
	it('follows what is typed and the language', () => {
		open(p('x'), code('a', 'bash'), code('if b'));
		cursorIn('a');
		editor.commands.insertContent(' if');
		expect(colored()).toEqual(['if']);
		cursorIn('if b');
		const at = codeAt(editor.state)!;
		expect(at.language).toBeNull();
		editor.view.dispatch(editor.state.tr.setNodeAttribute(at.pos, 'language', 'go'));
		expect(colored()).toEqual(['if', 'if']);
		editor.view.dispatch(editor.state.tr.setNodeAttribute(at.pos, 'language', null));
		expect(colored()).toEqual(['if']);
		// Text above moves them along.
		editor.commands.insertContentAt(1, 'more ');
		expect(colored()).toEqual(['if']);
	});
});

describe('a pasted list', () => {
	const GITLAB =
		'<ul class="task-list"><li class="task-list-item"><input type="checkbox" class="task-list-item-checkbox" checked disabled> done</li>' +
		'<li class="task-list-item"><input type="checkbox" disabled> open<ul class="task-list"><li><input type="checkbox" checked> below</li></ul></li></ul>';
	const GITHUB =
		'<ul class="contains-task-list"><li><p><input type="checkbox" checked=""> one</p></li><li>plain</li></ul>';

	it('keeps the ticks of GitLab and GitHub', () => {
		open(p());
		editor.view.pasteHTML(GITLAB);
		expect(shape()).toBe('tl(ti+(p("done")) ti(p("open") tl(ti+(p("below"))))) p');
		editor.destroy();
		open(p());
		editor.view.pasteHTML(GITHUB);
		expect(shape()).toBe('tl(ti+(p("one"))) ul(li(p("plain"))) p');
	});
	it('leaves other HTML and our own checklists alone', () => {
		expect(pastedChecklists('<ul><li>a</li></ul>')).toBe('<ul><li>a</li></ul>');
		open({
			type: 'taskList',
			content: [{ type: 'taskItem', attrs: { checked: true }, content: [p('own')] }]
		});
		const html = generateHTML(editor.getJSON(), buildRichtextExtensions());
		editor.destroy();
		open(p());
		editor.view.pasteHTML(html);
		expect(shape()).toBe('tl(ti+(p("own"))) p');
	});
	it('is made from Markdown when every line is an item', () => {
		open(p());
		paste({ 'text/plain': '- a\n  - b\n    1. c\n    2. d\n- [x] e\n- [ ] f <b>' });
		expect(shape()).toBe(
			'ul(li(p("a") ul(li(p("b") ol(li(p("c")) li(p("d"))))))) tl(ti+(p("e")) ti(p("f <b>"))) p'
		);
		editor.commands.undo();
		expect(shape()).toBe('p');
	});
	it('is not guessed', () => {
		for (const other of [
			'- yes',
			'- a\ntext',
			'  - a\n- b',
			'-a\n-b',
			'---\n---',
			'1.5 kg\n2.5 kg',
			'one\ntwo'
		])
			expect(markdownList(other), other).toBeNull();
		expect(markdownList('3. a\r\n\r\n4. b')).toContain('<ol start="3">');
		expect(markdownList('1. [x] a\n2. b')).toContain('[x] a');
	});
	it('stays text with Shift', () => {
		open(p());
		editor.view.pasteText('- a\n- b');
		expect(shape()).toBe('p("- a") p("- b")');
	});
	it('is found in what VS Code gives', () => {
		open(p());
		const html = '<div><span>- a</span></div><div><span>- b</span></div>';
		const text = { 'text/plain': '- a\n- b', 'text/html': html };
		paste({ ...text, 'vscode-editor-data': '{}' });
		expect(shape()).toBe('ul(li(p("a")) li(p("b"))) p');
	});
	it('stays text in code', () => {
		open(code('x'));
		cursorIn('x');
		paste({ 'text/plain': '- a\n- b' });
		expect(shape()).toBe('codeBlock("x- a\\n- b") p');
	});
});
