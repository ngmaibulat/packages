import { Editor, Extension, generateJSON } from '@tiptap/core';
import { CellSelection } from '@tiptap/pm/tables';
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildRichtextExtensions } from '../../lib/richtext/extensions.js';
import RichTextEditor from '../../lib/richtext/RichTextEditor.svelte';
import { pastedTables, setShares, sharesOf, tableAt } from '../../lib/richtext/tables.js';
import { columnShares } from '../../lib/richtext/tableWidths.js';
import { currentAlign, withoutDefaults } from '../../lib/richtext/textAlign.js';

type Json = { type: string; attrs?: Record<string, unknown>; content?: Json[]; text?: string };

beforeAll(() => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			disconnect() {}
		}
	);
});

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
	for (const f of cleanups.splice(0)) await f();
	document.body.replaceChildren();
});

const p = (text: string, attrs?: object) => ({
	type: 'paragraph',
	...(attrs && { attrs }),
	content: [{ type: 'text', text }]
});
const cell = (text: string, attrs?: object, type = 'tableCell') => ({
	type,
	attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null, ...attrs },
	content: [p(text)]
});
const table = (...rows: object[][]) => ({
	type: 'table',
	content: rows.map((content) => ({ type: 'tableRow', content }))
});
const doc = (...content: object[]) => ({ type: 'doc', content });
const TWO = doc(table([cell('a'), cell('b')], [cell('c'), cell('d')]), p('after'));

function open(content: object): Editor {
	const editor = new Editor({
		element: document.body.appendChild(document.createElement('div')),
		extensions: buildRichtextExtensions(),
		content
	});
	cleanups.push(() => editor.destroy());
	return editor;
}
function cursorIn(editor: Editor, text: string) {
	let at = 0;
	editor.state.doc.descendants((node, pos) => void (node.text === text && (at = pos)));
	editor.commands.setTextSelection(at);
}
const cols = (root: ParentNode) =>
	[...root.querySelectorAll('col')].map((c) => (c as HTMLElement).style.width);

describe('widths in a table', () => {
	it('are written into every cell and drawn at once, in one step for undo', () => {
		const editor = open(TWO);
		expect(cols(editor.view.dom)).toEqual([]);
		cursorIn(editor, 'c');
		editor.view.dispatch(setShares(editor.state.tr, tableAt(editor.state)!, [30, 70]));
		expect(cols(editor.view.dom)).toEqual(['30%', '70%']);
		const widths: unknown[] = [];
		editor.state.doc.descendants(
			(n) => void (n.type.name === 'tableCell' && widths.push(n.attrs.colwidth))
		);
		expect(widths).toEqual([[300], [700], [300], [700]]);
		editor.commands.undo();
		expect(cols(editor.view.dom)).toEqual([]);
		expect(editor.view.dom.querySelector('table')!.classList.contains('rt-table-sized')).toBe(
			false
		);
	});

	it('stay with their columns when one is added or taken out', () => {
		const editor = open(TWO);
		cursorIn(editor, 'a');
		editor.view.dispatch(setShares(editor.state.tr, tableAt(editor.state)!, [20, 80]));
		editor.commands.addColumnAfter();
		expect(sharesOf(editor.state.doc.firstChild!)).toEqual([13.3, 33.3, 53.3]);
		editor.commands.deleteColumn();
		expect(sharesOf(editor.state.doc.firstChild!)).toHaveLength(2);
	});

	it('are in the saved HTML; a table without widths is drawn as before', () => {
		const editor = open(TWO);
		expect(editor.getHTML()).not.toContain('rt-table-sized');
		cursorIn(editor, 'a');
		editor.view.dispatch(setShares(editor.state.tr, tableAt(editor.state)!, [30, 70]));
		const box = document.createElement('div');
		box.innerHTML = editor.getHTML();
		expect(box.querySelector('table')!.className).toBe('rt-table-sized');
		expect(cols(box)).toEqual(['30%', '70%']);
		const again = open(generateJSON(editor.getHTML(), buildRichtextExtensions()));
		expect(sharesOf(again.state.doc.firstChild!)).toEqual([30, 70]);
	});
});

describe('a pasted table', () => {
	const EXCEL = `<html><head><style>td{color:red}</style></head><body><!--StartFragment-->
		<table><col width=64><col width=128 span=2><tr><td rowspan=2>a</td><td colspan=2 align=right>b</td></tr>
		<tr><td>c</td><td align=right>1</td></tr><tr><td></td><td>e</td><td>f</td></tr></table><!--EndFragment--></body></html>`;
	const paste = (html: string) =>
		withoutDefaults(generateJSON(pastedTables(html), buildRichtextExtensions())) as Json;

	it('keeps rows, columns, merged cells and widths', () => {
		const rows = paste(EXCEL).content!.find((n) => n.type === 'table')!.content!;
		expect(rows.map((r) => r.content!.length)).toEqual([2, 2, 3]);
		expect(rows[0]!.content![0]!.attrs).toMatchObject({ rowspan: 2, colwidth: [64] });
		expect(rows[0]!.content![1]!.attrs).toMatchObject({
			colspan: 2,
			colwidth: [128, 128],
			align: 'right'
		});
		// The first <td> of this row stands in the second column.
		expect(rows[1]!.content![0]!.attrs).toMatchObject({ colwidth: [128] });
		expect(columnShares(rows[0]!.content!)).toEqual([20, 40, 40]);
	});

	it('text without a table is left alone', () => {
		expect(pastedTables('<p>a</p>')).toBe('<p>a</p>');
	});
});

describe('alignment', () => {
	const aligned = (editor: Editor) => {
		const out: unknown[] = [];
		editor.state.doc.descendants((n) => void (n.isTextblock && out.push(n.attrs.textAlign)));
		return out;
	};

	it('a paragraph and a heading; left stores nothing', () => {
		const editor = open(
			doc(
				{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'one' }] },
				p('two')
			)
		);
		editor.commands.selectAll();
		editor.commands.setTextAlign('center');
		expect(aligned(editor)).toEqual(['center', 'center']);
		expect(currentAlign(editor.state)).toBe('center');
		editor.commands.setTextAlign('left');
		expect(aligned(editor)).toEqual([null, null]);
		expect(JSON.stringify(withoutDefaults(editor.getJSON()))).not.toContain('textAlign');
	});

	it('all selected cells and no other', () => {
		const editor = open(TWO);
		cursorIn(editor, 'b');
		const $cell = editor.state.doc.resolve(
			tableAt(editor.state)!.tableStart + tableAt(editor.state)!.map.map[1]!
		);
		editor.view.dispatch(editor.state.tr.setSelection(CellSelection.colSelection($cell)));
		editor.commands.setTextAlign('right');
		expect(aligned(editor)).toEqual([null, 'right', null, 'right', null]);
	});

	it('the own alignment of a pasted cell can be taken away for one paragraph', () => {
		const many = { ...cell('x', { align: 'right' }), content: [p('x'), p('y')] };
		const editor = open(doc(table([many])));
		cursorIn(editor, 'x');
		expect(currentAlign(editor.state)).toBe('right');
		editor.commands.setTextAlign('left');
		expect(aligned(editor).slice(0, 2)).toEqual([null, 'right']);
		expect(currentAlign(editor.state)).toBe('left');
	});

	it('from another page only inside a table; from this editor always', () => {
		const read = (html: string) => JSON.stringify(generateJSON(html, buildRichtextExtensions()));
		expect(read('<p style="text-align: center">a</p>')).not.toContain('center');
		expect(read('<table><tr><td><p style="text-align: center">a</p></td></tr></table>')).toContain(
			'"textAlign":"center"'
		);
		const editor = open(doc(p('a', { textAlign: 'right' })));
		expect(read(editor.getHTML())).toContain('"textAlign":"right"');
		expect(read('<p data-text-align="justify">a</p>')).toContain('"textAlign":null');
	});
});

describe('the tools', () => {
	let live: Editor;
	const Catch = Extension.create({
		name: 'catch',
		onBeforeCreate() {
			live = this.editor;
		}
	});
	async function show(props: object = {}, value: object = TWO) {
		let json = '';
		const component = mount(RichTextEditor, {
			target: document.body,
			props: {
				value: JSON.stringify(value),
				onChange: (next: string) => (json = next),
				extensions: [Catch],
				...props
			}
		});
		cleanups.push(() => unmount(component));
		flushSync();
		await tick();
		return { json: () => JSON.parse(json) as Json, component };
	}
	const button = (name: string) =>
		document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
	async function press(name: string) {
		button(name)!.click();
		await tick();
		flushSync();
	}
	const selectText = async (index: number) => {
		cursorIn(live, ['a', 'b', 'c', 'd'][index]!);
		await tick();
		flushSync();
	};

	it('stand in a line while the cursor is in a table, and its place stays', async () => {
		await show();
		await selectText(0);
		expect(button('Insert row below')!.disabled).toBe(false);
		expect(button('Merge cells')!.disabled).toBe(true);
		await press('Insert row below');
		expect(document.querySelectorAll('.ProseMirror tr')).toHaveLength(3);
		expect(button('Split cell')!.disabled).toBe(true);
		const { map, tableStart } = tableAt(live.state)!;
		live.view.dispatch(
			live.state.tr.setSelection(
				CellSelection.create(live.state.doc, tableStart + map.map[0]!, tableStart + map.map[1]!)
			)
		);
		await tick();
		flushSync();
		expect(button('Merge cells')!.disabled).toBe(false);
		await press('Header row');
		expect(document.querySelectorAll('.ProseMirror th')).toHaveLength(2);
		expect(button('Header row')!.getAttribute('aria-pressed')).toBe('true');
	});

	it('are not there in a text without a table', async () => {
		await show({}, doc(p('a')));
		expect(document.querySelector('.rt-table-line')).toBeNull();
	});

	it('the width is a number', async () => {
		const { json } = await show();
		await selectText(0);
		const input = document.querySelector<HTMLInputElement>('.rt-table-width input')!;
		expect(input.value).toBe('50');
		input.value = '30';
		input.dispatchEvent(new Event('change', { bubbles: true }));
		await tick();
		expect(columnShares(json().content![0]!.content![0]!.content!)).toEqual([30, 70]);
	});

	it('that the app switched off say why', async () => {
		await show({ disabledTools: { rowBelow: 'not now', columnWidth: 'not now', textAlign: 'no' } });
		await selectText(0);
		expect(button('Insert row below')!.disabled).toBe(true);
		expect(button('Insert row below')!.title).toBe('Insert row below: not now');
		expect(button('Insert row above')!.disabled).toBe(false);
		expect(document.querySelector<HTMLInputElement>('.rt-table-width input')!.disabled).toBe(true);
		expect(button('Align right')!.disabled).toBe(true);
	});

	it('a new table asks for its size: 3 × 3, or by the arrows', async () => {
		const { json } = await show({}, doc(p('a')));
		await press('Table');
		const squares = document.querySelector<HTMLElement>('.rt-table-squares')!;
		expect(document.activeElement!.getAttribute('aria-label')).toBe('3 × 3');
		for (const key of ['ArrowRight', 'ArrowUp'])
			document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
		flushSync();
		expect(squares.querySelectorAll('.on')).toHaveLength(8);
		(document.activeElement as HTMLElement).click();
		await tick();
		const made = json().content!.find((n) => n.type === 'table')!;
		expect([made.content!.length, made.content![0]!.content!.length]).toEqual([2, 4]);
		expect(document.querySelector('.rt-table-squares')).toBeNull();
	});

	it('stored text holds no alignment that nobody chose', async () => {
		const { json } = await show();
		await selectText(0);
		await press('Insert row below');
		expect(JSON.stringify(json())).not.toContain('textAlign');
	});
});
