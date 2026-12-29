import { generateJSON, getSchema } from '@tiptap/core';
import { DOMSerializer, Node } from '@tiptap/pm/model';
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import content from '../../lib/richtext/content.css?raw';
import styles from '../../lib/richtext/richtext.css?raw';
import { buildRichtextExtensions } from '../../lib/richtext/extensions.js';
import { withoutDefaults } from '../../lib/richtext/textAlign.js';
import RichTextEditor from '../../lib/richtext/RichTextEditor.svelte';

const extensions = buildRichtextExtensions();
const task = (checked: boolean, text: string, ...more: object[]) => ({
	type: 'taskItem',
	attrs: { checked },
	content: [{ type: 'paragraph', content: [{ type: 'text', text }] }, ...more]
});
const DOC = {
	type: 'doc',
	content: [
		{
			type: 'taskList',
			content: [
				task(true, 'one', { type: 'taskList', content: [task(false, 'two')] }),
				task(false, 'three')
			]
		}
	]
};

function saved(): HTMLElement {
	const schema = getSchema(extensions);
	const box = document.createElement('div');
	box.append(
		DOMSerializer.fromSchema(schema).serializeFragment(Node.fromJSON(schema, DOC).content)
	);
	return box;
}

afterEach(() => document.body.replaceChildren());

describe('the checkboxes of a saved text', () => {
	it('are disabled, keep their ticks, and come in the order of the document', () => {
		const items = [...saved().querySelectorAll('li[data-type="taskItem"]')];
		expect(items.map((li) => li.querySelector('p')!.textContent)).toEqual(['one', 'two', 'three']);
		const boxes = items.map((li) => li.querySelector('input')!);
		expect(boxes.map((box) => box.disabled)).toEqual([true, true, true]);
		expect(boxes.map((box) => box.checked)).toEqual([true, false, false]);
	});

	it('survive copy and paste', () => {
		expect(withoutDefaults(generateJSON(saved().innerHTML, extensions))).toEqual(DOC);
	});

	it('work in the editor', async () => {
		let json = '';
		const editor = mount(RichTextEditor, {
			target: document.body,
			props: { value: JSON.stringify(DOC), onChange: (next: string) => (json = next) }
		});
		flushSync();
		const boxes = document.querySelectorAll<HTMLInputElement>('.ProseMirror input');
		expect([...boxes].some((box) => box.disabled)).toBe(false);
		boxes[1]!.click();
		await tick();
		expect(JSON.parse(json).content[0].content[0].content[1].content[0].attrs.checked).toBe(true);
		await unmount(editor);
	});
});

describe('styles', () => {
	const rules = (css: string) =>
		css
			.replace(/\/\*[\s\S]*?\*\//g, '')
			.match(/[^{}]+(?=\{)/g)!
			.map((s) => s.trim());

	it('a rule for a task never reaches the lists inside it', () => {
		const bad = rules(content).filter((s) => /taskList'\][^>]*\sli\b/.test(s.replace(/ > /g, '>')));
		expect(bad).toEqual([]);
	});

	it.each(['h1', 'h2', 'h3', 'ul:not', 'ol', 'a:not', 'p'])('the editor styles %s', (element) => {
		const found = rules(styles).filter((s) => s.startsWith(`.rt-content ${element}`));
		expect(found).not.toEqual([]);
		// What the app draws in a text keeps the app's look.
		expect(found.every((s) => s.includes('[data-rt-plain]'))).toBe(true);
	});
});
