import { Editor, type JSONContent } from '@tiptap/core';
import Collaboration from '@tiptap/extension-collaboration';
import { AllSelection } from '@tiptap/pm/state';
import * as Y from 'yjs';
import { afterEach, describe, expect, it } from 'vitest';
import { buildRichtextExtensions } from '../../lib/richtext/extensions.js';
import { insertDetails, insertLink } from '../../lib/richtext/editorActions.js';

// Commands on the real schema. Real key presses are checked in a browser: jsdom
// moves no cursor.

let editor: Editor;
afterEach(() => editor?.destroy());

const p = (text = ''): JSONContent =>
	text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' };
const li = (...content: JSONContent[]): JSONContent => ({ type: 'listItem', content });
const ul = (...items: JSONContent[]): JSONContent => ({ type: 'bulletList', content: items });
const quote = (...content: JSONContent[]): JSONContent => ({ type: 'blockquote', content });
const callout = (...content: JSONContent[]): JSONContent => ({
	type: 'callout',
	attrs: { kind: 'info' },
	content
});

function open(...content: JSONContent[]): Editor {
	editor = new Editor({
		element: document.createElement('div'),
		extensions: buildRichtextExtensions(),
		content: { type: 'doc', content }
	});
	return editor;
}

/** The document as nested names: `ul(li(p"a"))`. */
function shape(): string {
	const SHORT: Record<string, string> = {
		paragraph: 'p',
		bulletList: 'ul',
		orderedList: 'ol',
		listItem: 'li',
		taskList: 'tl',
		taskItem: 'ti'
	};
	const one = (node: JSONContent): string => {
		if (node.type === 'text') return JSON.stringify(node.text);
		const inner = (node.content ?? []).map(one).join(',');
		const tick = node.attrs?.checked ? '+' : '';
		return `${SHORT[node.type!] ?? node.type}${tick}${inner ? `(${inner})` : ''}`;
	};
	return (editor.getJSON().content ?? []).map(one).join(' ');
}

function cursorIn(text: string): void {
	let at = -1;
	editor.state.doc.descendants((node, pos) => {
		if (node.isText && node.text!.includes(text)) at = pos + node.text!.indexOf(text) + 1;
	});
	expect(at, `no "${text}"`).toBeGreaterThan(-1);
	editor.commands.setTextSelection(at);
}
const selectAll = () =>
	editor.view.dispatch(editor.state.tr.setSelection(new AllSelection(editor.state.doc)));

function type(text: string): void {
	for (const char of text) {
		const { from, to } = editor.state.selection;
		const taken = editor.view.someProp('handleTextInput', (f) =>
			f(editor.view, from, to, char, () => editor.state.tr.insertText(char, from, to))
		);
		if (!taken) editor.view.dispatch(editor.state.tr.insertText(char, from, to));
	}
}

function press(key: string, shiftKey = false): boolean {
	const event = new KeyboardEvent('keydown', { key, shiftKey });
	return Boolean(editor.view.someProp('handleKeyDown', (f) => f(editor.view, event)));
}

describe('list buttons after Ctrl+A', () => {
	it.each([
		['toggleBulletList', 'ul(li(p("a")),li(p("b"))) p'],
		['toggleOrderedList', 'ol(li(p("a")),li(p("b"))) p'],
		['toggleTaskList', 'tl(ti(p("a")),ti(p("b"))) p']
	] as const)('%s removes the list, makes it again, and adds nothing', (command, made) => {
		open(p('a'), p('b'), p());
		selectAll();
		for (let round = 0; round < 3; round++) {
			editor.commands[command]();
			expect(shape()).toBe(made);
			selectAll();
			editor.commands[command]();
			expect(shape()).toBe('p("a") p("b") p');
			selectAll();
		}
	});

	it('leaves an empty document usable', () => {
		open(p());
		selectAll();
		editor.commands.toggleBulletList();
		expect(shape()).toBe('ul(li(p)) p');
	});
});

describe('quote and callout', () => {
	it('frame the whole list from inside an item', () => {
		open(ul(li(p('a')), li(p('b'))), p());
		cursorIn('b');
		editor.commands.toggleBlockquote();
		expect(shape()).toBe('blockquote(ul(li(p("a")),li(p("b")))) p');
		editor.commands.toggleBlockquote();
		expect(shape()).toBe('ul(li(p("a")),li(p("b"))) p');
		editor.commands.setCallout({ kind: 'info' });
		expect(shape()).toBe('callout(ul(li(p("a")),li(p("b")))) p');
		editor.commands.unsetCallout();
		expect(shape()).toBe('ul(li(p("a")),li(p("b"))) p');
	});

	it('are removed whole, and the cursor stays in its word', () => {
		open(callout(p('one'), p('two')), p('z'));
		cursorIn('two');
		editor.commands.unsetCallout();
		expect(shape()).toBe('p("one") p("two") p("z")');
		expect(editor.state.selection.$from.parent.textContent).toBe('two');
	});

	it('take only the nearest frame off', () => {
		open(quote(p('a'), quote(p('b'))), p());
		cursorIn('b');
		editor.commands.toggleBlockquote();
		expect(shape()).toBe('blockquote(p("a"),p("b")) p');
	});

	it('stay inside a table cell', () => {
		open(
			{
				type: 'table',
				content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [ul(li(p('a')))] }] }]
			},
			p()
		);
		cursorIn('a');
		editor.commands.toggleBlockquote();
		expect(shape()).toContain('tableCell(blockquote(ul(li(p("a")))))');
	});

	it('are undone by one undo', () => {
		open(ul(li(p('a'))), p());
		cursorIn('a');
		editor.commands.toggleBlockquote();
		editor.commands.undo();
		expect(shape()).toBe('ul(li(p("a"))) p');
	});
});

describe('"- [ ] "', () => {
	it.each([
		['- [ ] a', 'tl(ti(p("a"))) p'],
		['- [] a', 'tl(ti(p("a"))) p'],
		['- [x] a', 'tl(ti+(p("a"))) p'],
		['[ ] a', 'tl(ti(p("a"))) p']
	])('%s', (typed, expected) => {
		open(p());
		editor.commands.setTextSelection(1);
		type(typed);
		expect(shape()).toBe(expected);
	});

	it('leaves the item of a longer list as typed', () => {
		open(ul(li(p('a')), li(p('b'))), p());
		cursorIn('b');
		editor.commands.setTextSelection(editor.state.selection.from - 1);
		type('[ ] ');
		expect(shape()).toBe('ul(li(p("a")),li(p("[ ] b"))) p');
	});

	it('keeps what is nested under the item', () => {
		open(ul(li(p('a'), ul(li(p('b'))))), p());
		cursorIn('a');
		editor.commands.setTextSelection(editor.state.selection.from - 1);
		type('[ ] ');
		expect(shape()).toBe('tl(ti(p("a"),ul(li(p("b"))))) p');
	});
});

describe('Tab', () => {
	it('stays in the editor in an item that cannot go deeper', () => {
		open(ul(li(p('a'))), p('z'));
		cursorIn('a');
		expect(press('Tab')).toBe(true);
		expect(shape()).toBe('ul(li(p("a"))) p("z")');
		cursorIn('z');
		expect(press('Tab')).toBe(false);
	});

	it('indents code, also code inside a list item', () => {
		const code: JSONContent = { type: 'codeBlock', content: [{ type: 'text', text: 'x' }] };
		open(ul(li(p('a')), li(p('b'), code)), p());
		cursorIn('x');
		editor.commands.setTextSelection(editor.state.selection.from - 1);
		expect(press('Tab')).toBe(true);
		expect(shape()).toBe('ul(li(p("a")),li(p("b"),codeBlock("  x"))) p');
		expect(press('Tab', true)).toBe(true);
		expect(shape()).toContain('codeBlock("x")');
	});

	it('nests an item in a table cell, then goes to the next cell', () => {
		const cell = (...content: JSONContent[]): JSONContent => ({ type: 'tableCell', content });
		open({
			type: 'table',
			content: [{ type: 'tableRow', content: [cell(ul(li(p('a')), li(p('b')))), cell(p('next'))] }]
		});
		cursorIn('b');
		press('Tab');
		expect(shape()).toContain('ul(li(p("a"),ul(li(p("b")))))');
		press('Tab');
		expect(editor.state.selection.$from.parent.textContent).toBe('next');
	});
});

describe('new blocks', () => {
	it('are still paragraphs, whatever the order of the extensions', () => {
		open(p());
		expect(editor.schema.topNodeType.contentMatch.defaultType?.name).toBe('paragraph');
	});
});

describe('collapsible section', () => {
	it('is open when inserted, closed when loaded, and its button has a name', () => {
		open(p('body'), p());
		cursorIn('body');
		insertDetails(editor);
		const box = editor.view.dom.querySelector('[data-type="details"]')!;
		const button = box.querySelector('button')!;
		expect(box.classList.contains('is-open')).toBe(true);
		expect(button.getAttribute('aria-expanded')).toBe('true');
		expect(button.getAttribute('aria-label')).toBe('Collapse section');

		const stored = editor.getJSON();
		expect(JSON.stringify(stored)).not.toContain('open');
		editor.destroy();
		open(...stored.content!);
		const loaded = editor.view.dom.querySelector('[data-type="details"]')!;
		expect(loaded.classList.contains('is-open')).toBe(false);
		expect(loaded.querySelector('button')!.getAttribute('aria-label')).toBe('Expand section');
	});
});

describe('links', () => {
	it('insert the address when nothing is selected, and the next word is not linked', () => {
		open(p('a '));
		editor.commands.setTextSelection(3);
		expect(insertLink(editor, 'example.com')).toBe(true);
		type(' b');
		const [, link, rest] = editor.getJSON().content![0]!.content!;
		expect(link).toMatchObject({
			text: 'example.com',
			marks: [{ type: 'link', attrs: { href: 'https://example.com' } }]
		});
		expect(rest).toEqual({ type: 'text', text: ' b' });
	});

	it('refuse what is not an address', () => {
		open(p('a'));
		expect(insertLink(editor, 'javascript:alert(1)')).toBe(false);
		expect(shape()).toBe('p("a")');
	});
});

describe('in a shared document', () => {
	it('the same commands work and are undone by one undo', async () => {
		editor = new Editor({
			element: document.createElement('div'),
			extensions: [
				...buildRichtextExtensions({ undoRedo: false }),
				Collaboration.configure({ document: new Y.Doc() })
			]
		});
		editor.commands.setContent({ type: 'doc', content: [ul(li(p('a')), li(p('b'))), p()] });
		// Yjs joins changes made within half a second into one undo step.
		await new Promise((resolve) => setTimeout(resolve, 600));
		cursorIn('a');
		editor.commands.toggleBlockquote();
		expect(shape()).toBe('blockquote(ul(li(p("a")),li(p("b")))) p');
		editor.commands.undo();
		expect(shape()).toBe('ul(li(p("a")),li(p("b"))) p');
		selectAll();
		editor.commands.toggleBulletList();
		expect(shape()).toBe('p("a") p("b") p');
	});
});
