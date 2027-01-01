import { Editor, type JSONContent } from '@tiptap/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildRichtextExtensions } from '../../lib/richtext/extensions.js';
import { pastedWordLists } from '../../lib/richtext/pasteLists.js';

// Written by hand after the format that Word is known to use; not copied from a Word.
vi.stubGlobal('ClipboardEvent', class extends Event {});
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

let editor: Editor;
afterEach(() => {
	editor?.destroy();
	document.body.replaceChildren();
});

const SHORT: Record<string, string> = {
	paragraph: 'p',
	heading: 'h',
	bulletList: 'ul',
	orderedList: 'ol',
	listItem: 'li',
	tableRow: 'tr',
	tableCell: 'td'
};
const shape = (nodes: JSONContent[]): string =>
	nodes
		.map((n) => {
			if (n.type === 'text')
				return JSON.stringify(n.text) + (n.marks ?? []).map((m) => `^${m.type}`).join('');
			const start = n.type === 'orderedList' && n.attrs?.start !== 1 ? `:${n.attrs!.start}` : '';
			return `${SHORT[n.type!] ?? n.type}${start}${n.content ? `(${shape(n.content)})` : ''}`;
		})
		.join(' ');
function pasted(html: string): string {
	editor = new Editor({
		element: document.body.appendChild(document.createElement('div')),
		extensions: buildRichtextExtensions(),
		content: { type: 'doc', content: [{ type: 'paragraph' }] }
	});
	editor.view.pasteHTML(html);
	return shape(editor.getJSON().content!).replace(/ p$/, '');
}

const STYLE = `<style><!--
 /* List Definitions */
 @list l0 {mso-list-id:1; mso-list-type:hybrid; mso-list-template-ids:1 2;}
@list l0:level1 {mso-level-number-format:bullet; mso-level-text:\\F0B7; font-family:Symbol;}
@list l0:level2 {mso-level-number-format:bullet; mso-level-text:o;}
@list l1:level1 {mso-level-tab-stop:none; text-indent:-18.0pt;}
@list l1:level2
	{mso-level-number-format:alpha-lower;
	mso-level-tab-stop:none;}
@list l1:level3 {mso-level-number-format:roman-lower;}
--></style>`;
const doc = (body: string, style = STYLE) =>
	`<html xmlns:o="urn:schemas-microsoft-com:office:office"><head>${style}</head><body lang=RU>\n<!--StartFragment-->\n${body}\n<!--EndFragment-->\n</body></html>`;
const line = (list: string, level: number, marker: string, words: string, lfo = 1) =>
	`<p class=MsoListParagraphCxSpMiddle style='margin-left:${level * 36}.0pt;text-indent:-18.0pt;\nmso-list:${list} level${level} lfo${lfo}'><![if !supportLists]><span style='font-family:Symbol;\nmso-bidi-font-family:Symbol'><span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>${words}<o:p></o:p></p>\n`;
const text = (words: string) => `<p class=MsoNormal>${words}<o:p></o:p></p>\n`;

describe('a list from Word for the computer', () => {
	it('keeps its levels and loses the markers', () => {
		const html = doc(
			line('l0', 1, '·', 'a') +
				line('l0', 2, 'o', 'b') +
				line('l0', 2, 'o', 'c') +
				line('l0', 1, '·', 'd')
		);
		expect(pasted(html)).toBe('ul(li(p("a") ul(li(p("b")) li(p("c")))) li(p("d")))');
	});
	it('has numbers where Word has numbers, letters or Roman numbers', () => {
		const html = doc(
			line('l1', 1, '1.', 'a') +
				line('l1', 2, 'a.', 'b') +
				line('l1', 3, 'i.', 'c') +
				line('l1', 1, '2.', 'd')
		);
		expect(pasted(html)).toBe('ol(li(p("a") ol(li(p("b") ol(li(p("c")))))) li(p("d")))');
	});
	it('reads the marker when there is no style block', () => {
		const html = doc(
			line('l7', 1, '1)', 'a') + line('l7', 2, 'o', 'b') + line('l7', 2, '§', 'c'),
			''
		);
		expect(pasted(html)).toBe('ol(li(p("a") ul(li(p("b")) li(p("c")))))');
	});
	it('goes on with its number after a paragraph', () => {
		const html = doc(line('l1', 1, '1.', 'a') + text('between') + line('l1', 1, '2.', 'b'));
		expect(pasted(html)).toBe('ol(li(p("a"))) p("between") ol:2(li(p("b")))');
		editor.destroy();
		const deep = line('l1', 2, 'c.', 'x') + text('y') + line('l1', 3, 'iv.', 'z');
		expect(pasted(doc(deep))).toBe('ol:3(li(p("x"))) p("y") ol:4(li(p("z")))');
	});
	it('is another list when Word says so', () => {
		const html = doc(
			line('l1', 1, '1.', 'a') + line('l1', 1, '1.', 'b', 2) + line('l0', 1, '·', 'c', 3)
		);
		expect(pasted(html)).toBe('ol(li(p("a"))) ol(li(p("b"))) ul(li(p("c")))');
	});
	it('may skip a level or begin with a deeper one', () => {
		const html = doc(
			line('l0', 2, 'o', 'a') +
				line('l0', 1, '·', 'b') +
				line('l0', 3, '§', 'c') +
				line('l0', 2, 'o', 'd')
		);
		// Level 3 has no rule here: the marker says it is a bullet.
		expect(pasted(html)).toBe('ul(li(p("a"))) ul(li(p("b") ul(li(p("c"))) ul(li(p("d")))))');
	});
	it('keeps bold, italic and links, and works in a cell', () => {
		const words = 'x <b>bold</b> <i>it</i> <a href="https://example.com/">site</a>';
		const html = doc(
			`<table><tr><td>${line('l0', 1, '·', words)}${line('l0', 1, '·', 'y')}</td><td>${text('z')}</td></tr></table>`
		);
		expect(pasted(html)).toBe(
			'table(tr(td(ul(li(p("x " "bold"^bold " " "it"^italic " " "site"^link)) li(p("y")))) td(p("z"))))'
		);
	});
	it('leaves a heading with a number a heading', () => {
		const heading = `<h1 style='mso-list:l1 level1 lfo1'><span style='mso-list:Ignore'>1. </span>Title</h1>`;
		expect(pasted(doc(heading + line('l0', 1, '·', 'a')))).toMatch(
			/^h\("1\. Title"\) ul\(li\(p\("a"\)\)\)/
		);
	});
	it('goes away with one undo', () => {
		pasted(doc(line('l0', 1, '·', 'a') + line('l0', 2, 'o', 'b')));
		editor.commands.undo();
		expect(shape(editor.getJSON().content!)).toBe('p');
	});
});

describe('a list from Word in the browser', () => {
	const item = (tag: string, level: number, words: string, start = 1, id = 1) =>
		`<div class="ListContainerWrapper SCXW1"><${tag} role="list" start="${start}"><li data-leveltext="x" data-listid="${id}" data-aria-posinset="1" data-aria-level="${level}" role="listitem" class="OutlineElement"><p class="Paragraph"><span class="TextRun"><span class="NormalTextRun">${words}</span></span><span class="EOP">&nbsp;</span></p></li></${tag}></div>`;
	it('is one list again', () => {
		const html = item('ul', 1, 'a') + item('ul', 2, 'b') + item('ol', 3, 'c') + item('ul', 1, 'd');
		expect(pasted(html)).toBe('ul(li(p("a") ul(li(p("b") ol(li(p("c")))))) li(p("d")))');
	});
	it('keeps its numbers after a paragraph', () => {
		const html =
			item('ol', 1, 'a') + '<div><p>x</p></div>' + item('ol', 1, 'b', 2) + item('ol', 1, 'c', 3);
		expect(pasted(html)).toBe('ol(li(p("a"))) p("x") ol:2(li(p("b")) li(p("c")))');
	});
});

describe('other HTML', () => {
	it('is not touched', () => {
		for (const html of [
			'<p>a</p>',
			'<ul><li aria-level="1">Google</li></ul>',
			'<p style="mso-list:none">a</p>'
		])
			expect(pastedWordLists(html)).toBe(html);
	});
});
