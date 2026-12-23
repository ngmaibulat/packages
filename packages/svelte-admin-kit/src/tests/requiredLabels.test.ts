import { describe, expect, it } from 'vitest';
import { createRawSnippet, type ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import ConfirmDialog from '../lib/overlay/ConfirmDialog.svelte';
import Dialog from '../lib/overlay/Dialog.svelte';
import MultiSelectDialog from '../lib/overlay/MultiSelectDialog.svelte';

// The types are the feature here, so `pnpm typecheck` is what runs most of this
// file: an unused `@ts-expect-error` is an error.
const children = createRawSnippet(() => ({ render: () => '<p>x</p>' }));

type DialogProps = ComponentProps<typeof Dialog>;
type ConfirmProps = ComponentProps<typeof ConfirmDialog>;

export const accepted: DialogProps[] = [
	{ title: 'T', children, closeLabel: 'Schließen' },
	{ title: 'T', children, closeLabel: 'Schließen', showClose: Math.random() > 1 },
	{ title: 'T', children, showClose: false }
];
// @ts-expect-error the ✕ is drawn, so it needs a name
export const unnamed: DialogProps = { title: 'T', children };

const confirm = { title: 'T', confirmLabel: 'Löschen', cancelLabel: 'Abbrechen', onConfirm() {} };
// @ts-expect-error the ✕ is drawn in this layout as well
export const unnamedAlert: ConfirmProps = { ...confirm, layout: 'alert' };
// @ts-expect-error no default for the buttons
export const unnamedButtons: ConfirmProps = { title: 'T', closeLabel: 'x', onConfirm() {} };
// @ts-expect-error `closeLabel` among others
export const unnamedPicker: ComponentProps<typeof MultiSelectDialog> = { items: [], selected: [] };

describe('dialogs carry no English of their own', () => {
	it.each(['dialog', 'alert'] as const)('ConfirmDialog, layout %s', (layout) => {
		const { body } = render(ConfirmDialog, {
			props: { ...confirm, layout, closeLabel: 'Schließen' }
		});
		expect(body).toContain('aria-label="Schließen"');
		expect(body).not.toMatch(/Close|Cancel|Confirm/);
	});

	it('Dialog without a close button needs no label', () => {
		const { body } = render(Dialog, { props: accepted[2] });
		expect(body).not.toContain('<button');
	});
});
