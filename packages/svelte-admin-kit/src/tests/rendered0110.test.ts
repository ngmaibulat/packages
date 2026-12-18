import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import Drawer from '../lib/overlay/Drawer.svelte';
import Toast from '../lib/feedback/Toast.svelte';
import { defaultIcons } from '../lib/icon/icons';

/* Markup checks for 0.11.0, rendered with `svelte/server` (see rendered090). */
const html = (markup: string) => createRawSnippet(() => ({ render: () => markup }));
const panelStyle = (body: string) =>
	body.match(/class="sak-drawer-panel[^"]*"[^>]*style="([^"]*)"/)?.[1] ?? '';

describe('Drawer side and width', () => {
	it('keeps the start edge at 20rem by default', () => {
		const { body } = render(Drawer, {
			props: { closeLabel: 'Close', children: html('<p>x</p>') }
		});
		expect(body).toContain('sak-drawer-start');
		expect(panelStyle(body)).toContain('width: min(20rem, 84vw)');
	});

	it('anchors to the end edge with the given width, still capped at 84vw', () => {
		const { body } = render(Drawer, {
			props: { closeLabel: 'Close', side: 'end', width: '30rem', children: html('<p>x</p>') }
		});
		expect(body).toContain('sak-drawer-end');
		expect(body).not.toContain('sak-drawer-start');
		expect(panelStyle(body)).toContain('width: min(30rem, 84vw)');
	});
});

describe('Toast', () => {
	it('renders the live region empty while closed', () => {
		const { body } = render(Toast, { props: { message: 'Saved' } });
		expect(body).toContain('role="status"');
		expect(body).toContain('aria-live="polite"');
		expect(body).not.toContain('Saved');
		expect(body).not.toContain('sak-toast-neutral');
	});

	it('shows the message, the action and the ✕ when open', () => {
		const { body } = render(Toast, {
			props: {
				open: true,
				message: 'Row deleted',
				actionLabel: 'Undo',
				onaction: () => {},
				closeLabel: 'Close'
			}
		});
		expect(body).toContain('Row deleted');
		expect(body).toMatch(/<button[^>]*class="sak-toast-action[^"]*"[^>]*>Undo<\/button>/);
		expect(body).toMatch(/<button[^>]*aria-label="Close"/);
	});

	it('draws no action without a handler and no ✕ without a label', () => {
		const { body } = render(Toast, {
			props: { open: true, message: 'Saved', actionLabel: 'Undo' }
		});
		expect(body).not.toContain('sak-toast-action');
		expect(body).not.toContain('sak-toast-x');
	});

	it('announces an error assertively, with an icon for the tone', () => {
		const { body } = render(Toast, {
			props: { open: true, message: 'Not saved', tone: 'error' }
		});
		expect(body).toContain('role="alert"');
		expect(body).toContain('aria-live="assertive"');
		expect(body).toContain('sak-toast-icon');
		expect(body).toContain(defaultIcons.alertCircle);
	});

	it('takes rich content instead of the message', () => {
		const { body } = render(Toast, {
			props: { open: true, message: 'plain', children: html('<span>3 rows <b>deleted</b></span>') }
		});
		expect(body).toContain('<b>deleted</b>');
		expect(body).not.toContain('plain');
	});

	it('places itself at the bottom centre unless told bottom-end', () => {
		expect(render(Toast, { props: {} }).body).toContain('sak-toast-bottom ');
		expect(render(Toast, { props: { placement: 'bottom-end' } }).body).toContain(
			'sak-toast-bottom-end'
		);
	});
});
