import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import Chip from '../lib/data/Chip.svelte';
import ChipSummary from '../lib/data/ChipSummary.svelte';
import RadioGroup from '../lib/controls/RadioGroup.svelte';
import TextInput from '../lib/controls/TextInput.svelte';
import Alert from '../lib/feedback/Alert.svelte';
import Button from '../lib/controls/Button.svelte';

/*
 * Markup checks, rendered with `svelte/server` — the node environment has no
 * DOM, but server rendering produces the same attributes the browser gets,
 * which is what accessible names and ARIA state are.
 */
const text = (html: string) => createRawSnippet(() => ({ render: () => `<span>${html}</span>` }));

describe('Chip', () => {
	it('names its remove button from removeLabel', () => {
		const { body } = render(Chip, {
			props: { label: 'example.com', removeLabel: 'Remove example.com', onremove: () => {} }
		});
		expect(body).toMatch(/<button[^>]*type="button"[^>]*aria-label="Remove example.com"/);
	});

	it('has no button when it cannot be removed', () => {
		const { body } = render(Chip, { props: { label: 'static', tone: 'info' } });
		expect(body).not.toContain('<button');
		expect(body).toContain('sak-chip-tone-info');
	});

	it('is what ChipSummary renders its chips with', () => {
		const { body } = render(ChipSummary, {
			props: {
				items: [
					{ id: 'a', label: 'Anna' },
					{ id: 'b', label: 'Boris' }
				],
				max: 1,
				moreLabel: (n: number) => `+${n} more`,
				emptyLabel: 'nobody'
			}
		});
		expect(body).toContain('sak-chip-md');
		expect(body).toContain('+1 more');
	});
});

describe('RadioGroup', () => {
	const options = [
		{ value: 'a', label: 'Alpha' },
		{ value: 'b', label: 'Beta', help: 'second' },
		{ value: 'c', label: 'Gamma', disabled: true }
	];

	it('gives every radio one shared name and checks the bound value', () => {
		const { body } = render(RadioGroup, { props: { options, value: 'b', legend: 'Pick' } });
		const names = [...body.matchAll(/type="radio"[^>]*name="([^"]+)"/g)].map((m) => m[1]);
		expect(names).toHaveLength(3);
		expect(new Set(names).size).toBe(1);
		expect(body).toMatch(/<input[^>]*value="b"[^>]*checked/);
		expect(body).not.toMatch(/<input[^>]*value="a"[^>]*checked/);
		expect(body).toContain('<legend');
	});

	it('uses the name it is given', () => {
		const { body } = render(RadioGroup, { props: { options, name: 'mode' } });
		expect([...body.matchAll(/name="mode"/g)]).toHaveLength(3);
	});

	it('points the fieldset at the error when there is one', () => {
		const { body } = render(RadioGroup, { props: { options, error: 'Choose one' } });
		const id = body.match(/<fieldset[^>]*aria-describedby="([^"]+)"/)?.[1];
		expect(id).toBeTruthy();
		expect(body).toContain(`id="${id}"`);
		expect(body).toMatch(/<fieldset[^>]*role="radiogroup"[^>]*aria-invalid="true"/);
	});
});

describe('TextInput reveal', () => {
	it('adds a pressed-state toggle with a constant name', () => {
		const { body } = render(TextInput, {
			props: { type: 'password', reveal: true, revealLabel: 'Show password', hideLabel: 'Hide' }
		});
		expect(body).toMatch(/<input[^>]*type="password"/);
		expect(body).toMatch(/<button[^>]*aria-label="Show password"[^>]*aria-pressed="false"/);
	});

	it('does nothing on a field that is not a password', () => {
		const { body } = render(TextInput, {
			props: { type: 'text', reveal: true, revealLabel: 'Show' }
		});
		expect(body).not.toContain('<button');
	});
});

describe('Alert', () => {
	it('renders as before without actions or dismiss', () => {
		const { body } = render(Alert, { props: { children: text('Saved') } });
		expect(body).not.toContain('sak-alert-row');
		expect(body).not.toContain('<button');
	});

	it('names the dismiss button and draws the actions', () => {
		const { body } = render(Alert, {
			props: {
				variant: 'info',
				children: text('New version'),
				actions: text('<button>Reload</button>'),
				ondismiss: () => {},
				dismissLabel: 'Dismiss'
			}
		});
		expect(body).toMatch(/<button[^>]*aria-label="Dismiss"/);
		expect(body).toContain('sak-alert-actions');
	});
});

describe('Button link', () => {
	it('underlines always only when asked, and only for link', () => {
		const always = render(Button, {
			props: { variant: 'link', tone: 'danger', underline: 'always', children: text('Delete') }
		}).body;
		expect(always).toContain('sak-btn-underline');
		expect(always).toContain('sak-btn-tone-danger');
		const ghost = render(Button, {
			props: { variant: 'ghost', underline: 'always', children: text('x') }
		}).body;
		expect(ghost).not.toContain('sak-btn-underline');
	});
});
