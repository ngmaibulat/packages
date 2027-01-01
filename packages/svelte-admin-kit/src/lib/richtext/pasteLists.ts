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

const WORD_ITEM = /mso-list:\s*(l\d+)\s+level(\d+)\s+(lfo\d+)/i;
const WORD_MARKER = /mso-list:\s*ignore/i;

type WordItem = {
	/** What stands in the page for this item. */
	box: Element;
	/** Its words go into the new item. */
	body: Element[];
	level: number;
	ordered: boolean;
	start: number;
	/** Items of one list; another one beside it stays another list. */
	list: string;
};

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };

/** The number that a marker shows: "3.", "1.2.", "c)", "iv.". 1 when it cannot be read. */
function numberOf(marker: string, format: string): number {
	const last = /([\p{L}\d]+)[^\p{L}\d]*$/u.exec(marker)?.[1]?.toLowerCase() ?? '';
	if (/^\d+$/.test(last)) return Number(last);
	if (/roman/.test(format) && /^[ivxlcdm]+$/.test(last)) {
		const digits = [...last].map((letter) => ROMAN[letter]!);
		return digits.reduce((sum, d, i) => sum + (d < (digits[i + 1] ?? 0) ? -d : d), 0);
	}
	if (/^([a-z])\1*$/.test(last)) return (last.length - 1) * 26 + last.charCodeAt(0) - 96;
	return 1;
}

/** A paragraph of Word for the computer. Takes the marker out of it. */
function deskItem(box: Element, formats: ReadonlyMap<string, string>): WordItem | null {
	// A heading with a number stays a heading, and its number stays text.
	const found = box.tagName === 'P' ? WORD_ITEM.exec(box.getAttribute('style') ?? '') : null;
	if (!found) return null;
	const [, list, level, lfo] = found;
	let marker = '';
	for (const span of [...box.querySelectorAll('[style]')]) {
		if (!WORD_MARKER.test(span.getAttribute('style')!) || !box.contains(span)) continue;
		marker ||= (span.textContent ?? '').replace(/\s+/g, '');
		// The span around it has only the font of the marker.
		let out = span;
		while (out.parentElement !== box && out.parentElement!.textContent === span.textContent)
			out = out.parentElement!;
		out.remove();
	}
	for (const end of [...box.querySelectorAll('*')])
		if (end.tagName === 'O:P' && !end.textContent?.trim()) end.remove();
	const format = formats.get(`${list}:${level}`.toLowerCase());
	const ordered = format
		? !/bullet|image|none/.test(format)
		: /^\(?(?:\d+(?:\.\d+)*|[a-z]{1,5})[.)]$|^\d+(?:\.\d+)*$/i.test(marker);
	return {
		box,
		body: [box],
		level: Number(level),
		ordered,
		start: ordered ? numberOf(marker, format ?? '') : 1,
		list: `${list} ${lfo}`
	};
}

/** Word in the browser gives every item a list of its own, with the level beside it. */
function webItems(box: Element): WordItem[] | null {
	const inner = box.tagName === 'DIV' ? box.children : [box];
	const list = inner.length === 1 ? inner[0]! : null;
	if (!list || !/^[UO]L$/.test(list.tagName) || list.children.length === 0) return null;
	const lines = [...list.children];
	if (!lines.every((line) => line.tagName === 'LI' && line.hasAttribute('data-aria-level')))
		return null;
	for (const end of list.querySelectorAll('.EOP')) end.remove();
	const ordered = list.tagName === 'OL';
	return lines.map((line, i) => ({
		box,
		body: line.querySelector(':scope > p') ? [...line.children] : [line],
		level: Number(line.getAttribute('data-aria-level')) || 1,
		ordered,
		start: (Number(list.getAttribute('start')) || 1) + i,
		list: line.getAttribute('data-listid') ?? ''
	}));
}

function wordLists(items: readonly WordItem[], page: Document): Element[] {
	let at = 0;
	const lists = (level: number): Element[] => {
		const out: Element[] = [];
		while (at < items.length && items[at]!.level >= level) {
			const first = items[at]!;
			const list = page.createElement(first.ordered ? 'ol' : 'ul');
			if (first.ordered && first.start !== 1) list.setAttribute('start', String(first.start));
			while (at < items.length) {
				const item = items[at]!;
				if (
					item.level !== first.level ||
					item.ordered !== first.ordered ||
					item.list !== first.list
				)
					break;
				at++;
				const line = page.createElement('li');
				for (const part of item.body) {
					const words = page.createElement('p');
					words.append(...part.childNodes);
					line.append(words);
				}
				line.append(...lists(first.level + 1));
				list.append(line);
			}
			out.push(list);
		}
		return out;
	};
	return lists(0);
}

/**
 * Lists of Word as real lists. Word for the computer sends paragraphs with a marker as text, Word in
 * the browser one list for each item. HTML without their marks is returned as it is.
 */
export function pastedWordLists(html: string): string {
	if (!/mso-list:\s*l\d|data-aria-level/i.test(html)) return html;
	// What a level looks like stands only in the style block. No format there means 1, 2, 3.
	const formats = new Map<string, string>();
	for (const [, list, level, rules] of html.matchAll(/@list\s+(l\d+):level(\d+)\s*\{([^}]*)\}/gi))
		formats.set(
			`${list}:${level}`.toLowerCase(),
			/mso-level-number-format:\s*([\w-]+)/i.exec(rules!)?.[1]?.toLowerCase() ?? 'decimal'
		);
	const page = new DOMParser().parseFromString(html, 'text/html');
	let run: WordItem[] = [];
	const finish = () => {
		if (run.length === 0) return;
		const boxes = [...new Set(run.map((item) => item.box))];
		const lists = wordLists(run, page);
		boxes[0]!.before(...lists);
		for (const box of boxes) box.remove();
		run = [];
	};
	const walk = (parent: Element) => {
		for (const child of [...parent.childNodes]) {
			if (child.nodeType === Node.TEXT_NODE && child.textContent!.trim()) finish();
			if (child.nodeType !== Node.ELEMENT_NODE) continue;
			const box = child as Element;
			const desk = deskItem(box, formats);
			const items = desk ? [desk] : webItems(box);
			if (items) {
				run.push(...items);
				continue;
			}
			finish();
			walk(box);
			finish();
		}
	};
	walk(page.body);
	finish();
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
					transformPastedHTML: (html) => pastedChecklists(pastedWordLists(html)),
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
