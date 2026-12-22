import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import RichTextEditor from '../lib/richtext/RichTextEditor.svelte';
import RemovableEditor from './RemovableEditor.svelte';

// 0.13.2: a browser fires `blur` synchronously when a focused element is taken
// out of the document. tiptap answers with a transaction, and a state write at
// that moment throws state_unsafe_mutation. jsdom drops the focus silently, so
// that one piece of browser behaviour is reproduced here.
const nativeRemove = Element.prototype.remove;
let blursOnRemoval = 0;

beforeEach(() => {
	blursOnRemoval = 0;
	vi.spyOn(Element.prototype, 'remove').mockImplementation(function (this: Element) {
		const active = document.activeElement;
		const losesFocus = active !== null && active !== document.body && this.contains(active);
		nativeRemove.call(this);
		if (losesFocus) {
			blursOnRemoval += 1;
			active.dispatchEvent(new FocusEvent('blur'));
		}
	});
});

afterEach(() => {
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

function editable(): HTMLElement {
	const found = document.querySelector<HTMLElement>('.ProseMirror');
	if (!found) throw new Error('the editor is not mounted');
	return found;
}

describe('RichTextEditor', () => {
	it('can be removed by its parent while it has the focus', async () => {
		// jsdom reports an exception thrown in an event listener on `window`.
		const errors: unknown[] = [];
		const onError = (event: ErrorEvent) => {
			event.preventDefault();
			errors.push(event.error);
		};
		window.addEventListener('error', onError);
		try {
			const parent = mount(RemovableEditor, { target: document.body });
			flushSync();
			editable().focus();
			await tick();
			expect(document.activeElement).toBe(editable());

			parent.close();
			flushSync();
			await tick();

			expect(blursOnRemoval).toBe(1); // the case under test did happen
			expect(errors).toEqual([]);
			expect(document.querySelector('.rt-editor')).toBeNull();
			await unmount(parent);
		} finally {
			window.removeEventListener('error', onError);
		}
	});

	it('still updates the toolbar after a transaction', async () => {
		const editor = mount(RichTextEditor, {
			target: document.body,
			props: { value: '', onChange: () => {} }
		});
		flushSync();
		const bold = () => document.querySelector<HTMLButtonElement>('.rt-tb-tone-mark');
		expect(bold()?.getAttribute('aria-pressed')).toBe('false');

		bold()?.click();
		await tick();
		flushSync();
		expect(bold()?.getAttribute('aria-pressed')).toBe('true');
		await unmount(editor);
	});
});
