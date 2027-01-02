import { Editor, generateHTML, generateJSON, type JSONContent } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import { buildRichtextExtensions } from '../../lib/richtext/extensions.js';
import {
	addProperty,
	canInsertProperties,
	insertProperties,
	isPropertiesTable,
	propertiesAt
} from '../../lib/richtext/properties.js';
import { TABLE_TOOLS } from '../../lib/richtext/tableActions.js';

let editor: Editor;
afterEach(() => {
	editor?.destroy();
	document.body.replaceChildren();
});

const p = (value = ''): JSONContent => ({
	type: 'paragraph',
	...(value && { content: [{ type: 'text', text: value }] })
});
const row = (name: string, value: string, ...more: string[]): JSONContent => ({
	type: 'tableRow',
	content: [
		{ type: 'tableHeader', content: [p(name)] },
		...[value, ...more].map((v) => ({ type: 'tableCell', content: [p(v)] }))
	]
});
const properties = (...rows: JSONContent[]): JSONContent => ({
	type: 'table',
	attrs: { layout: 'properties' },
	content: rows
});
function open(...content: JSONContent[]) {
	editor = new Editor({
		element: document.body.appendChild(document.createElement('div')),
		extensions: buildRichtextExtensions({}),
		content: { type: 'doc', content }
	});
	return editor;
}
function cursorIn(value: string) {
	let at = -1;
	editor.state.doc.descendants((node, pos) => {
		if (node.isText && node.text!.includes(value)) at = pos + 1;
	});
	editor.commands.setTextSelection(at);
}
const names = () => {
	const out: string[][] = [];
	editor.state.doc.firstChild!.forEach((r) => {
		out.push([r.firstChild!.textContent, r.lastChild!.textContent]);
	});
	return out;
};
function paste(html: string) {
	const event = new Event('paste', { bubbles: true, cancelable: true });
	Object.assign(event, {
		clipboardData: {
			types: ['text/html'],
			files: [],
			getData: (type: string) => (type === 'text/html' ? html : '')
		}
	});
	editor.view.dom.dispatchEvent(event);
}

describe('properties', () => {
	it('start with one empty row, the cursor in the name, and a line below', () => {
		open(p());
		expect(insertProperties(editor)).toBe(true);
		expect(editor.getJSON().content!.map((n) => n.type)).toEqual(['table', 'paragraph']);
		expect(propertiesAt(editor.state)).toMatchObject({ row: 0, column: 0 });
		editor.commands.insertContent('Owner');
		expect(names()).toEqual([['Owner', '']]);
	});
	it('can start with names, the cursor in the first value', () => {
		open(p());
		insertProperties(editor, ['Owner', 'Status']);
		editor.commands.insertContent('Ann');
		expect(names()).toEqual([
			['Owner', 'Ann'],
			['Status', '']
		]);
	});
	it('are not put into a table', () => {
		open(properties(row('a', 'b')), p());
		cursorIn('b');
		expect(canInsertProperties(editor)).toBe(false);
		expect(insertProperties(editor)).toBe(false);
	});
	it('get a row below the current one', () => {
		open(properties(row('a', 'x'), row('b', 'y')), p());
		cursorIn('a');
		addProperty(editor, 'Status');
		editor.commands.insertContent('ok');
		addProperty(editor);
		editor.commands.insertContent('New');
		expect(names()).toEqual([
			['a', 'x'],
			['Status', 'ok'],
			['New', ''],
			['b', 'y']
		]);
	});
	it('lose the current row', () => {
		open(properties(row('a', 'x'), row('b', 'y')), p());
		cursorIn('a');
		TABLE_TOOLS.rowDelete.command(editor, false);
		expect(names()).toEqual([['b', 'y']]);
	});
	it('are drawn as a table with names, and read from a page again', () => {
		const json = { type: 'doc', content: [properties(row('a', 'x'))] };
		const html = generateHTML(json, buildRichtextExtensions({}));
		expect(html).toMatch(/class="[^"]*rt-properties/);
		expect(html).not.toContain('presentation');
		const [table] = generateJSON(html, buildRichtextExtensions({})).content as JSONContent[];
		expect(table!.attrs!.layout).toBe('properties');
		expect(isPropertiesTable(table as never)).toBe(true);
	});
	it('of another shape are an ordinary table', () => {
		const wide = properties(row('a', 'x', 'y'));
		expect(isPropertiesTable(wide as never)).toBe(false);
		open(wide, p());
		cursorIn('x');
		expect(propertiesAt(editor.state)).toBeNull();
		expect(editor.view.dom.querySelector('.rt-properties')).toBeNull();
	});
	it('keep two columns when wider cells are pasted, and take rows of two', () => {
		open(properties(row('a', 'x')), p());
		cursorIn('x');
		paste('<table><tr><td>1</td><td>2</td><td>3</td></tr></table>');
		expect(editor.state.doc.firstChild!.child(0).childCount).toBe(2);
		expect(editor.state.doc.firstChild!.child(0).child(1).textContent).toContain('123');

		editor.destroy();
		open(properties(row('a', 'x')), p());
		cursorIn('a');
		paste('<table><tr><td>b</td><td>y</td></tr><tr><td>c</td><td>z</td></tr></table>');
		expect(names()).toEqual([
			['b', 'y'],
			['c', 'z']
		]);
	});
});
