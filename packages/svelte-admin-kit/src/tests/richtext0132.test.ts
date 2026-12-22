import { describe, expect, it } from 'vitest';
import source from '../lib/richtext/RichTextEditor.svelte?raw';

// 0.13.2: a transaction can arrive while Svelte is removing the editor (the
// browser's `blur`), and a state write at that moment throws. There is no DOM
// in this test environment, so the wiring is checked in the source.
describe('RichTextEditor onTransaction', () => {
	it('only queues the toolbar update', () => {
		expect(source).toMatch(/onTransaction: queueTick\b/);
	});

	it('writes `tick` in one place: the microtask, while the editor exists', () => {
		expect(source.match(/\btick\s*(\+=|\+\+|=(?!=))/g)).toHaveLength(2); // declaration + bump
		expect(source).toMatch(
			/queueMicrotask\(\(\) => \{\s*tickQueued = false;\s*if \(editor\) tick \+= 1;/
		);
	});
});
