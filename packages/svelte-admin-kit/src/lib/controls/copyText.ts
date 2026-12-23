/**
 * Puts text on the clipboard; with `html`, both, and the target of the paste
 * takes what it can use. Resolves to whether it worked, and never rejects.
 *
 * Call it from a click or a key press: a browser refuses anything else.
 */
export async function copyText(text: string, html?: string): Promise<boolean> {
	// Exists only on https:// and localhost.
	const clipboard = globalThis.navigator?.clipboard as Clipboard | undefined;
	if (clipboard && html && typeof ClipboardItem !== 'undefined') {
		try {
			await clipboard.write([
				new ClipboardItem({
					'text/html': new Blob([html], { type: 'text/html' }),
					'text/plain': new Blob([text], { type: 'text/plain' })
				})
			]);
			return true;
		} catch {
			// Plain text may still be allowed.
		}
	}
	if (clipboard) {
		try {
			await clipboard.writeText(text);
			return true;
		} catch {
			// The old way needs no permission.
		}
	}
	return copyBySelection(text, html);
}

function copyBySelection(text: string, html: string | undefined): boolean {
	if (typeof document === 'undefined') return false;
	const focused = document.activeElement;
	const area = document.createElement('textarea');
	area.value = text;
	area.readOnly = true;
	area.style.position = 'fixed';
	area.style.opacity = '0';
	// A modal dialog makes everything outside itself inert, and what is inert
	// cannot be selected.
	(focused?.closest('dialog[open]') ?? document.body).append(area);
	const onCopy = (event: ClipboardEvent) => {
		event.preventDefault();
		event.stopImmediatePropagation();
		event.clipboardData?.setData('text/plain', text);
		if (html) event.clipboardData?.setData('text/html', html);
	};
	document.addEventListener('copy', onCopy, true);
	try {
		area.select();
		return document.execCommand('copy');
	} catch {
		return false;
	} finally {
		document.removeEventListener('copy', onCopy, true);
		area.remove();
		if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
	}
}
