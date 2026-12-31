import { Extension } from '@tiptap/core';
import { DOMParser as SliceParser, type ResolvedPos, type Slice } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

// Lists that come from the clipboard. Nothing is guessed: a text that is not a list as a whole
// stays as it is.

const LINE = /^( *)(?:([-*+])|(\d{1,9})[.)]) +(\S.*)$/;
const TICK = /^\[([ xX])\] +(\S.*)$/;

type Item = {
	indent: number;
	kind: 'ul' | 'ol' | 'task';
	start: number;
	done: boolean;
	text: string;
};

/**
 * Plain text as HTML of a list, or null when it is not one: every line that is not empty has to
 * be an item, and there are at least two. "- yes" alone is a line of a talk.
 */
export function markdownList(text: string): string | null {
	const lines = text
		.replace(/\r\n?/g, '\n')
		.replace(/\t/g, '    ')
		.split('\n')
		.filter((line) => line.trim());
	if (lines.length < 2) return null;
	const items: Item[] = [];
	for (const line of lines) {
		const found = LINE.exec(line);
		if (!found) return null;
		const [, spaces, bullet, number, words] = found;
		const tick = bullet ? TICK.exec(words!) : null;
		items.push({
			indent: spaces!.length,
			kind: tick ? 'task' : bullet ? 'ul' : 'ol',
			start: Number(number ?? 1),
			done: tick !== null && tick[1] !== ' ',
			text: (tick?.[2] ?? words!).trimEnd()
		});
	}
	// Lines that begin further left than the first one are cut out of something else.
	if (items.some((item) => item.indent < items[0]!.indent)) return null;
	return listHtml(items);
}

const escape = (text: string) =>
	text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function listHtml(items: readonly Item[]): string {
	let at = 0;
	const lists = (indent: number): string => {
		let html = '';
		while (at < items.length && items[at]!.indent >= indent) {
			const { kind, start, indent: own } = items[at]!;
			html +=
				kind === 'task'
					? '<ul data-type="taskList">'
					: kind === 'ul'
						? '<ul>'
						: `<ol${start === 1 ? '' : ` start="${start}"`}>`;
			while (at < items.length) {
				const item = items[at]!;
				if (item.kind !== kind || Math.abs(item.indent - own) > 1) break;
				at++;
				const below = lists(own + 2);
				const words = `<p>${escape(item.text)}</p>${below}`;
				html +=
					kind === 'task'
						? `<li data-type="taskItem" data-checked="${item.done}"><div>${words}</div></li>`
						: `<li>${words}</li>`;
			}
			html += kind === 'ol' ? '</ol>' : '</ul>';
		}
		return html;
	};
	return lists(0);
}

/**
 * Checklists of GitLab and GitHub, `<li><input type="checkbox">`, as checklists of the editor.
 * Without this an ordinary list remains and the ticks are lost.
 */
export function pastedChecklists(html: string): string {
	if (!/type=["']?checkbox/i.test(html)) return html;
	const page = new DOMParser().parseFromString(html, 'text/html');
	const boxOf = (item: Element): Element | null => {
		const box = item.querySelector('input[type="checkbox"]');
		return box?.closest('li') === item ? box : null;
	};
	// The innermost lists first: an outer item moves with everything in it.
	for (const list of [...page.querySelectorAll('ul, ol')].reverse()) {
		if (list.getAttribute('data-type') === 'taskList') continue;
		const items = [...list.children].filter((child) => child.tagName === 'LI');
		if (!items.some(boxOf)) continue;
		// Lines without a box between lines with one become a list of their own, without a tick.
		const parts: Element[] = [];
		let ticks: boolean | null = null;
		for (const item of items) {
			const box = boxOf(item);
			if (ticks !== Boolean(box)) {
				ticks = Boolean(box);
				const part = page.createElement(ticks ? 'ul' : list.tagName);
				if (ticks) part.setAttribute('data-type', 'taskList');
				parts.push(part);
			}
			if (!box) {
				parts.at(-1)!.append(item);
				continue;
			}
			const line = page.createElement('li');
			line.setAttribute('data-type', 'taskItem');
			line.setAttribute('data-checked', String(box.hasAttribute('checked')));
			box.remove();
			const body = page.createElement('div');
			body.append(...item.childNodes);
			line.append(body);
			parts.at(-1)!.append(line);
		}
		list.replaceWith(...parts);
	}
	return page.body.innerHTML;
}

function sliceOf(html: string, view: EditorView, context: ResolvedPos): Slice {
	const body = new DOMParser().parseFromString(html, 'text/html').body;
	return SliceParser.fromSchema(view.state.schema).parseSlice(body, { context });
}

/** Client only. Ctrl+Shift+V and code always take the text as it is. */
export const ListPaste = Extension.create({
	name: 'listPaste',
	addProseMirrorPlugins() {
		return [
			new Plugin({
				props: {
					transformPastedHTML: pastedChecklists,
					clipboardTextParser: (text, $context, plain, view) => {
						const html = plain || $context.parent.type.spec.code ? null : markdownList(text);
						// `null` leaves the text to ProseMirror; its type does not say so.
						return (html && sliceOf(html, view, $context)) as Slice;
					},
					// VS Code gives the lines of a Markdown file as coloured HTML too.
					handlePaste(view, event) {
						const { $from } = view.state.selection;
						const data = event.clipboardData;
						if (!data?.types.includes('vscode-editor-data') || $from.parent.type.spec.code)
							return false;
						// With Ctrl+Shift+V the browser leaves the HTML out.
						const html = data.getData('text/html') && markdownList(data.getData('text/plain'));
						if (!html) return false;
						view.dispatch(
							view.state.tr
								.replaceSelection(sliceOf(html, view, $from))
								.scrollIntoView()
								.setMeta('paste', true)
								.setMeta('uiEvent', 'paste')
						);
						return true;
					}
				}
			})
		];
	}
});
