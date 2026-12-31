import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { flushSync, mount, tick, unmount, type ComponentProps } from 'svelte';
import { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import RichTextEditor from '../../lib/richtext/RichTextEditor.svelte';
import { buildRichtextExtensions } from '../../lib/richtext/extensions.js';
import { withoutDefaults } from '../../lib/richtext/textAlign.js';

// 0.33.0: the words of a picture, the list of kinds, the app's lines in the "/" menu.

const editorOf = (content: unknown) =>
	new Editor({ extensions: buildRichtextExtensions(), content: content as object });
const picture = (attrs: object) => ({
	type: 'doc',
	content: [{ type: 'image', attrs: { src: '/a.png', ...attrs } }]
});

describe('a picture', () => {
	it('is a bare img without a caption, and is stored as before', () => {
		const e = editorOf(picture({ alt: 'x' }));
		expect(e.getHTML()).toBe('<img src="/a.png" alt="x">');
		const attrs = withoutDefaults(e.getJSON()).content![0]!.attrs!;
		expect(attrs).not.toHaveProperty('caption');
		expect(attrs).not.toHaveProperty('decorative');
	});
	it('goes through HTML with all its words', () => {
		const e = editorOf(picture({ alt: 'Flow', caption: 'A < B', width: 300 }));
		expect(e.getHTML()).toBe(
			'<figure class="rt-figure"><img src="/a.png" alt="Flow" width="300"><figcaption>A &lt; B</figcaption></figure>'
		);
		const again = editorOf(e.getHTML());
		expect(again.getJSON()).toEqual(e.getJSON());
		const plain = editorOf(picture({ decorative: true, alt: 'old' }));
		expect(plain.getHTML()).toContain('alt=""');
		expect(editorOf(plain.getHTML()).getJSON().content![0]!.attrs!.decorative).toBe(true);
	});
	it('leaves a figure with a table or several pictures as its content', () => {
		const e = editorOf(
			'<figure><img src="/a.png"><img src="/b.png"><figcaption>C</figcaption></figure>'
		);
		expect(e.getJSON().content!.filter((n) => n.type === 'image')).toHaveLength(2);
	});
});

describe('RichTextEditor 0.33.0', () => {
	beforeAll(() => {
		const rect = () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 });
		Range.prototype.getClientRects ??= () => [] as never;
		Range.prototype.getBoundingClientRect ??= rect as never;
		globalThis.ResizeObserver ??= class {
			observe() {}
			disconnect() {}
			unobserve() {}
		} as never;
		HTMLElement.prototype.showPopover ??= () => {};
		HTMLElement.prototype.hidePopover ??= () => {};
	});
	let component: ReturnType<typeof mount> | undefined;
	afterEach(async () => {
		if (component) await unmount(component);
		component = undefined;
		document.body.replaceChildren();
	});
	type Props = ComponentProps<typeof RichTextEditor>;
	async function open(content: unknown, props: Partial<Props> = {}) {
		let json = '';
		component = mount(RichTextEditor, {
			target: document.body,
			props: { value: JSON.stringify(content), onChange: (j) => (json = j), ...props }
		});
		flushSync();
		await tick();
		const editor = (document.querySelector('.ProseMirror') as unknown as { editor: Editor }).editor;
		const settle = async () => {
			await tick();
			flushSync();
			await tick();
			flushSync();
		};
		return { editor, settle, json: () => JSON.parse(json) };
	}
	const button = (text: string) =>
		[...document.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text))!;

	it('writes the description and the caption of the selected picture', async () => {
		const { editor, settle, json } = await open(picture({}));
		editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 0)));
		await settle();
		button('Caption').click();
		await settle();
		const [alt, caption] = [...document.querySelectorAll('textarea')];
		alt!.value = '  Two  collectors ';
		alt!.dispatchEvent(new Event('input', { bubbles: true }));
		caption!.value = 'Data flow';
		caption!.dispatchEvent(new Event('input', { bubbles: true }));
		button('Done').click();
		await settle();
		expect(json().content[0].attrs).toMatchObject({ alt: 'Two collectors', caption: 'Data flow' });
		expect(document.querySelector('.rt-figcaption')?.textContent).toBe('Data flow');
		expect(editor.state.selection).toBeInstanceOf(NodeSelection);
	});

	it('says why a picture cannot be changed', async () => {
		const { editor, settle } = await open(picture({}), { disabledTools: { picture: 'Not now' } });
		editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 0)));
		await settle();
		button('Caption').click();
		await settle();
		expect(document.querySelector('.rt-image-panel')).toBeNull();
		expect(document.querySelector('.rt-line-note')?.textContent).toBe('Not now');
	});

	it('sets one of six kinds from the list and by keys', async () => {
		const { editor, settle, json } = await open({
			type: 'doc',
			content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Title' }] }]
		});
		await settle();
		document.querySelector<HTMLElement>('.rt-kind-button')!.click();
		await settle();
		const items = [...document.querySelectorAll<HTMLElement>('[role=menuitemradio]')];
		expect(items).toHaveLength(7);
		expect(items[0]!.getAttribute('aria-checked')).toBe('true');
		items[5]!.click();
		await settle();
		expect(json().content[0]).toMatchObject({ type: 'heading', attrs: { level: 5 } });
		expect(document.querySelector('.rt-kind-now')?.textContent).toBe('Heading 5');
		const press = (key: string) =>
			editor.view.dom.dispatchEvent(
				new KeyboardEvent('keydown', { key, ctrlKey: true, altKey: true, bubbles: true })
			);
		press('6');
		press('6');
		expect(json().content[0].attrs.level).toBe(6);
		press('0');
		expect(json().content[0].type).toBe('paragraph');
	});

	it('runs a line of the app in the "/" menu after the typed text is gone', async () => {
		let found = '';
		const { editor, settle } = await open(
			{ type: 'doc', content: [{ type: 'paragraph' }] },
			{
				slashItems: [
					{ key: 'date', label: 'Date', icon: 'date', run: () => (found = `[${editor.getText()}]`) }
				]
			}
		);
		editor.commands.focus();
		editor.commands.insertContent('/dat');
		await settle();
		await new Promise((r) => setTimeout(r, 20));
		const line = document.querySelector<HTMLElement>('.rt-suggest-item');
		expect(line?.textContent).toContain('Date');
		editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(found).toBe('[]');
	});
});
