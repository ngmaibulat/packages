import { describe, expect, it } from 'vitest';
import {
	clampWidth,
	isToggleShortcut,
	isTypingTarget,
	resolveSidebarPrefs,
	shouldToggleSidebar,
	SIDEBAR_MAX_WIDTH,
	SIDEBAR_MIN_WIDTH
} from '../lib/folders/sidebar';

function el(tag: string, opts: { editable?: boolean; inside?: string } = {}) {
	return {
		tagName: tag,
		isContentEditable: opts.editable === true,
		closest: (sel: string) => (opts.inside && sel.includes(opts.inside) ? {} : null)
	} as unknown as EventTarget;
}

const key = (over: Partial<KeyboardEvent> = {}) =>
	({
		key: 'b',
		code: 'KeyB',
		ctrlKey: true,
		metaKey: false,
		altKey: false,
		shiftKey: false,
		target: el('DIV'),
		defaultPrevented: false,
		...over
	}) as KeyboardEvent;

describe('the Ctrl+B toggle', () => {
	it('fires on Ctrl+B and on Cmd+B on a Mac only', () => {
		expect(isToggleShortcut(key(), false)).toBe(true);
		expect(isToggleShortcut(key(), true)).toBe(false);
		expect(isToggleShortcut(key({ ctrlKey: false, metaKey: true }), true)).toBe(true);
		expect(isToggleShortcut(key({ shiftKey: true }), false)).toBe(false);
		expect(isToggleShortcut(key({ key: 'ש', code: 'KeyB' }), false)).toBe(true);
		expect(isToggleShortcut(key({ key: 'k', code: 'KeyK' }), false)).toBe(false);
	});

	it('does not fire in a field, in a rich-text editor, in a code editor, or when already handled', () => {
		expect(shouldToggleSidebar(key({ target: el('INPUT') }), false)).toBe(false);
		expect(shouldToggleSidebar(key({ target: el('TEXTAREA') }), false)).toBe(false);
		expect(shouldToggleSidebar(key({ target: el('P', { editable: true }) }), false)).toBe(false);
		expect(
			shouldToggleSidebar(key({ target: el('SPAN', { inside: '.ProseMirror' }) }), false)
		).toBe(false);
		expect(
			shouldToggleSidebar(key({ target: el('DIV', { inside: '.monaco-editor' }) }), false)
		).toBe(false);
		expect(shouldToggleSidebar(key({ defaultPrevented: true }), false)).toBe(false);
		expect(shouldToggleSidebar(key(), false)).toBe(true);
		expect(isTypingTarget(null)).toBe(false);
	});
});

describe('stored panel state', () => {
	it('reads what was stored and falls back on anything malformed', () => {
		expect(
			resolveSidebarPrefs(JSON.stringify({ open: false, width: 300, expanded: ['a', 1] }))
		).toEqual({
			open: false,
			width: 300,
			expanded: ['a']
		});
		expect(resolveSidebarPrefs('nope').open).toBe(true);
		expect(resolveSidebarPrefs(null).expanded).toEqual([]);
	});

	it('keeps the width within bounds', () => {
		expect(clampWidth(10)).toBe(SIDEBAR_MIN_WIDTH);
		expect(clampWidth(9999)).toBe(SIDEBAR_MAX_WIDTH);
		expect(resolveSidebarPrefs(JSON.stringify({ width: 9999 })).width).toBe(SIDEBAR_MAX_WIDTH);
	});
});
