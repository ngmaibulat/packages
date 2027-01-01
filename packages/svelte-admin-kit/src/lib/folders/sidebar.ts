// What FolderSidebar keeps on the device, and its shortcut. Pure, so that it can be tested.

/** Panel width bounds, in CSS pixels. */
export const SIDEBAR_MIN_WIDTH = 180;
export const SIDEBAR_MAX_WIDTH = 480;
export const SIDEBAR_DEFAULT_WIDTH = 264;

export type SidebarPrefs = {
	open: boolean;
	width: number;
	/** Ids of the folders the reader opened. */
	expanded: string[];
};

export const DEFAULT_SIDEBAR_PREFS: SidebarPrefs = {
	open: true,
	width: SIDEBAR_DEFAULT_WIDTH,
	expanded: []
};

export function clampWidth(width: number): number {
	if (!Number.isFinite(width)) return SIDEBAR_DEFAULT_WIDTH;
	return Math.round(Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, width)));
}

/** Stored text → prefs; anything malformed falls back field by field. */
export function resolveSidebarPrefs(raw: string | null | undefined): SidebarPrefs {
	if (!raw) return { ...DEFAULT_SIDEBAR_PREFS, expanded: [] };
	let v: unknown;
	try {
		v = JSON.parse(raw);
	} catch {
		return { ...DEFAULT_SIDEBAR_PREFS, expanded: [] };
	}
	const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
	return {
		open: typeof r.open === 'boolean' ? r.open : DEFAULT_SIDEBAR_PREFS.open,
		width: typeof r.width === 'number' ? clampWidth(r.width) : SIDEBAR_DEFAULT_WIDTH,
		expanded: Array.isArray(r.expanded)
			? r.expanded.filter((x): x is string => typeof x === 'string').slice(0, 500)
			: []
	};
}

/**
 * Where a keystroke must stay the field's own: a text field, a select, any
 * contenteditable (a rich-text editor, where Ctrl+B is bold) or a code editor.
 * The check walks up, so a nested element counts.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
	const el = target as (Element & { isContentEditable?: boolean }) | null;
	if (!el || typeof (el as Element).closest !== 'function') return false;
	if (el.isContentEditable) return true;
	const tag = el.tagName;
	if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
	return (
		el.closest('[contenteditable="true"], [contenteditable=""], .ProseMirror, .monaco-editor') !==
		null
	);
}

/** Ctrl+B (Cmd+B on macOS), nothing else held. */
export function isToggleShortcut(
	event: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
	mac: boolean
): boolean {
	// `code` too: on a keyboard of another alphabet the key gives another letter.
	const key = event.code === 'KeyB' || event.key === 'b' || event.key === 'B';
	if (!key || event.altKey || event.shiftKey) return false;
	return mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

/** Whether this keydown toggles the panel: the shortcut, outside a field, not handled yet. */
export function shouldToggleSidebar(
	event: Pick<
		KeyboardEvent,
		'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'target' | 'defaultPrevented'
	>,
	mac: boolean
): boolean {
	if (event.defaultPrevented) return false;
	if (!isToggleShortcut(event, mac)) return false;
	return !isTypingTarget(event.target);
}

export function isMacPlatform(nav: { platform?: string; userAgent?: string } | undefined): boolean {
	if (!nav) return false;
	return /Mac|iPhone|iPad|iPod/i.test(nav.platform || nav.userAgent || '');
}
