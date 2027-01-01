import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount, type Component } from 'svelte';
import FilterPanel, { type FilterGroup } from '../lib/controls/FilterPanel.svelte';
import TriStateFilter from '../lib/controls/TriStateFilter.svelte';
import { parseTriState, serializeTriState, type TriStateMap } from '../lib/filters/triState';

let mounted: Record<string, unknown>[] = [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function show(component: Component<any, any, any>, props: Record<string, unknown>) {
	mounted.push(mount(component, { target: document.body, props }));
	flushSync();
}
beforeEach(() => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			disconnect() {}
		}
	);
});
afterEach(async () => {
	await Promise.all(mounted.map((one) => unmount(one)));
	mounted = [];
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

const options = [
	{ value: 'open', label: 'Open' },
	{ value: 'wait', label: 'Waiting for reply' },
	{ value: 'done', label: 'Done' }
];
const ids = options.map((o) => o.value);
const labels = {
	...{ all: 'All', except: 'All except {list}', reset: 'Reset' },
	...{ stateDefault: 'Default', stateInclude: 'Include', stateExclude: 'Exclude' }
};
const group = (name: string) => document.querySelector(`[role=radiogroup][aria-label="${name}"]`);
const state = (name: string, label: string) =>
	group(name)!.querySelector<HTMLButtonElement>(`[aria-label=${label}]`)!;
const summary = () => document.querySelector('summary')!.textContent!.trim();

describe('TriStateFilter', () => {
	const filter = (text: string | null, more = {}) => {
		const sent: (string | null)[] = [];
		const props = $state({
			...{ label: 'Status', options, labels, value: parseTriState(text, ids) },
			onchange: (next: TriStateMap) => {
				sent.push(serializeTriState(next));
				props.value = next;
			},
			...more
		});
		show(TriStateFilter, props);
		return sent;
	};

	it('the first Include means "only this", and the button says it', () => {
		const sent = filter(null);
		expect(summary()).toBe('All');
		state('Open', 'Include').click();
		flushSync();
		expect(sent).toEqual(['open']);
		expect(summary()).toBe('Open');
		expect(state('Done', 'Exclude').getAttribute('aria-checked')).toBe('true');
		state('Open', 'Include').click();
		flushSync();
		expect(sent).toEqual(['open', null]);
	});

	it('only excluded values: "All except", and a button that resets', () => {
		const sent = filter('!done');
		expect(summary()).toBe('All except Done');
		[...document.querySelectorAll('button')]
			.find((b) => b.textContent!.trim() === 'Reset')!
			.click();
		flushSync();
		expect(sent).toEqual([null]);
		expect(document.body.textContent).not.toContain('Reset');
	});

	it('keeps a row for a value that nobody offers any more', () => {
		filter('!gone');
		expect(group('gone')).not.toBeNull();
	});

	it('the search leaves pinned rows and those that are set', () => {
		filter('!done', { search: { placeholder: 'Find', noMatches: 'Nothing', pinned: ['open'] } });
		const input = document.querySelector<HTMLInputElement>('input[type=search]')!;
		const type = (text: string) => {
			input.value = text;
			input.dispatchEvent(new Event('input', { bubbles: true }));
			flushSync();
		};
		type('reply WAIT');
		expect(group('Waiting for reply')).not.toBeNull();
		type('zzz');
		expect(group('Waiting for reply')).toBeNull();
		expect(group('Open')).not.toBeNull();
		expect(group('Done')).not.toBeNull();
		expect(document.body.textContent).toContain('Nothing');
	});

	it('takes a rule of your own for the search', () => {
		const matches = vi.fn((_: string, label: string) => label === 'Done');
		filter(null, { search: { placeholder: 'Find', noMatches: 'Nothing' }, matches });
		const input = document.querySelector<HTMLInputElement>('input[type=search]')!;
		input.value = 'x';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		flushSync();
		expect(document.querySelectorAll('[role=radiogroup]')).toHaveLength(1);
		expect(matches).toHaveBeenCalledWith('x', 'Done');
	});
});

describe('FilterPanel', () => {
	it('sends one name with its text for each kind of filter', () => {
		const groups: FilterGroup[] = [
			{
				id: 'g',
				label: 'State',
				controls: [
					{
						...{ kind: 'tri', name: 'status', label: 'Status', all: 'All', options },
						value: parseTriState(null, ids)
					},
					{ kind: 'select', name: 'sort', label: 'Sort', all: 'Any', options, value: '' },
					{ kind: 'flag', name: 'late', label: 'Late', count: 3, on: false },
					{ kind: 'flag', name: 'mine', label: 'Mine', on: true }
				]
			}
		];
		const onchange = vi.fn();
		show(FilterPanel, {
			...{ id: 'f', label: 'Filters', groups, onchange },
			triLabels: (all: string) => ({ ...labels, all })
		});
		expect(document.querySelector('[role=group][aria-labelledby=f-g]')).not.toBeNull();
		state('Done', 'Exclude').click();
		const select = document.querySelector('select')!;
		select.value = 'open';
		select.dispatchEvent(new Event('change', { bubbles: true }));
		const flag = (name: string) =>
			[...document.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find((b) =>
				b.textContent!.includes(name)
			)!;
		expect(flag('Late').textContent).toContain('3');
		flag('Late').click();
		flag('Mine').click();
		expect(onchange.mock.calls).toEqual([
			['status', '!done'],
			['sort', 'open'],
			['late', '1'],
			['mine', null]
		]);
	});
});
