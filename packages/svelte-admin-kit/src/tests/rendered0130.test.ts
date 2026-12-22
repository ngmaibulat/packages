import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import Field from '../lib/controls/Field.svelte';
import Textarea from '../lib/controls/Textarea.svelte';
import TextInput from '../lib/controls/TextInput.svelte';
import DialogPinned from '../lib/overlay/DialogPinned.svelte';

/* Markup checks for 0.13.0, rendered with `svelte/server` (see rendered090). */
const html = (markup: string) => createRawSnippet(() => ({ render: () => markup }));
const counterClass = (body: string) => body.match(/class="(sak-counter[ "][^"]*)/)?.[1] ?? '';

describe.each([
	['TextInput', TextInput],
	['Textarea', Textarea]
])('%s counter', (_name, Component) => {
	const body = (props: Record<string, unknown>) =>
		render(Component, { props: { label: 'Name', ...props } }).body;

	it('draws nothing without the prop, or without maxlength', () => {
		for (const props of [{ maxlength: 80 }, { counter: true }, { counter: 70 }]) {
			const out = body({ value: 'x'.repeat(75), ...props });
			expect(out).not.toContain('sak-counter');
			expect(out).not.toContain('sak-field-head');
		}
	});

	it('is always visible with `true`, an empty field included', () => {
		const out = body({ value: '', maxlength: 80, counter: true });
		expect(out).toContain('0 / 80');
		expect(counterClass(out)).not.toContain('sak-counter-off');
	});

	it('appears at the threshold and marks the limit', () => {
		const at = (n: number) =>
			counterClass(body({ value: 'x'.repeat(n), maxlength: 80, counter: 70 }));
		expect(at(69)).toContain('sak-counter-off');
		expect(at(70)).not.toContain('sak-counter-off');
		expect(at(70)).not.toContain('sak-counter-full');
		expect(at(80)).toContain('sak-counter-full');
	});

	it('keeps the count out of the label and out of the accessibility tree', () => {
		const out = body({ value: 'abc', maxlength: 80, counter: true });
		expect(out.match(/<label[\s\S]*?<\/label>/)?.[0]).not.toContain('sak-counter');
		expect(out).toMatch(/class="sak-counter[^>]*aria-hidden="true"/);
		expect(out).toMatch(/role="status"[^>]*aria-live="polite"/);
		expect(out).not.toContain('aria-invalid');
	});
});

describe('Field', () => {
	it('adds the label row only for labelEnd', () => {
		const children = html('<input />');
		expect(render(Field, { props: { label: 'Name', children } }).body).not.toContain(
			'sak-field-head'
		);
		const { body } = render(Field, { props: { children, labelEnd: html('<b>end</b>') } });
		expect(body).toContain('sak-field-head');
		expect(body).toContain('<b>end</b>');
		expect(body).not.toContain('<label');
	});
});

describe('DialogPinned', () => {
	it('renders its content with the caller’s class', () => {
		const { body } = render(DialogPinned, {
			props: { class: 'mine', children: html('<p>Name</p>') }
		});
		expect(body).toMatch(/class="sak-dialog-pinned mine/);
		expect(body).toContain('<p>Name</p>');
	});
});
