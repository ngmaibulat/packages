import { describe, expect, it } from 'vitest';
import {
	NONE,
	applyTriState,
	clearTriState,
	describeTriState,
	parseTriState,
	passesTriState,
	serializeTriState,
	type TriStateMap
} from '../lib/filters/triState';

const STATUSES = ['OPEN', 'REVIEWING', 'CLOSED', 'HOLD'];

function states(map: TriStateMap): Record<string, string> {
	return Object.fromEntries(map);
}

describe('parseTriState', () => {
	it('no parameter: everything Default', () => {
		const map = parseTriState(null, STATUSES);
		expect(states(map)).toEqual({
			OPEN: 'default',
			REVIEWING: 'default',
			CLOSED: 'default',
			HOLD: 'default'
		});
	});

	it('one plain value means "only this" — every other value excluded', () => {
		const map = parseTriState('OPEN', STATUSES);
		expect(states(map)).toEqual({
			OPEN: 'include',
			REVIEWING: 'exclude',
			CLOSED: 'exclude',
			HOLD: 'exclude'
		});
	});

	it('includes + explicit defaults', () => {
		const map = parseTriState('OPEN,~REVIEWING', STATUSES);
		expect(states(map)).toEqual({
			OPEN: 'include',
			REVIEWING: 'default',
			CLOSED: 'exclude',
			HOLD: 'exclude'
		});
	});

	it('excludes only: unmentioned values stay Default', () => {
		const map = parseTriState('!CLOSED,!HOLD', STATUSES);
		expect(states(map)).toEqual({
			OPEN: 'default',
			REVIEWING: 'default',
			CLOSED: 'exclude',
			HOLD: 'exclude'
		});
	});

	it('keeps a value nobody offers any more', () => {
		const map = parseTriState('gone-id', ['a', 'b']);
		expect(states(map)).toEqual({ a: 'exclude', b: 'exclude', 'gone-id': 'include' });
	});

	it('ignores empty tokens and bare prefixes', () => {
		expect(states(parseTriState(' , !,~ ', ['a']))).toEqual({ a: 'default' });
	});
});

describe('serializeTriState', () => {
	it('round-trips every canonical form', () => {
		for (const raw of ['OPEN', 'OPEN,~REVIEWING', 'OPEN,REVIEWING', '!CLOSED,!HOLD']) {
			expect(serializeTriState(parseTriState(raw, STATUSES))).toBe(raw);
		}
	});

	it('all Default serializes to null (parameter deleted)', () => {
		expect(serializeTriState(parseTriState(null, STATUSES))).toBeNull();
	});
});

describe('applyTriState', () => {
	it('the first include excludes every other value', () => {
		const map = applyTriState(parseTriState(null, STATUSES), 'OPEN', 'include');
		expect(serializeTriState(map)).toBe('OPEN');
		expect(states(map).CLOSED).toBe('exclude');
	});

	it('include Open, then Reviewing back to Default shows both', () => {
		let map = applyTriState(parseTriState(null, STATUSES), 'OPEN', 'include');
		map = applyTriState(map, 'REVIEWING', 'default');
		expect(serializeTriState(map)).toBe('OPEN,~REVIEWING');
		const shown = STATUSES.filter((s) => passesTriState(map, s));
		expect(shown).toEqual(['OPEN', 'REVIEWING']);
	});

	it('a second include does not re-exclude a deliberate Default', () => {
		let map = parseTriState('OPEN,~REVIEWING', STATUSES);
		map = applyTriState(map, 'HOLD', 'include');
		expect(states(map)).toEqual({
			OPEN: 'include',
			REVIEWING: 'default',
			CLOSED: 'exclude',
			HOLD: 'include'
		});
	});

	it('switching the only include back to Default resets every other value', () => {
		let map = parseTriState('OPEN', STATUSES);
		map = applyTriState(map, 'OPEN', 'default');
		expect(serializeTriState(map)).toBeNull();
		expect(STATUSES.every((s) => passesTriState(map, s))).toBe(true);
	});

	it('switching the only include to Exclude leaves "all except this one"', () => {
		const map = applyTriState(parseTriState('OPEN,~REVIEWING', STATUSES), 'OPEN', 'exclude');
		expect(serializeTriState(map)).toBe('!OPEN');
	});

	it('removing one of several includes touches nothing else', () => {
		const map = applyTriState(parseTriState('OPEN,HOLD', STATUSES), 'OPEN', 'default');
		expect(states(map)).toEqual({
			OPEN: 'default',
			REVIEWING: 'exclude',
			CLOSED: 'exclude',
			HOLD: 'include'
		});
	});

	it('exclude touches only its own value', () => {
		const map = applyTriState(parseTriState(null, STATUSES), 'CLOSED', 'exclude');
		expect(serializeTriState(map)).toBe('!CLOSED');
	});

	it('clearTriState puts everything back to Default', () => {
		expect(serializeTriState(clearTriState(parseTriState('OPEN', STATUSES)))).toBeNull();
	});
});

describe('passesTriState', () => {
	it('maps a missing row value to the NONE entry', () => {
		const map = parseTriState(NONE, ['u1', 'u2', NONE]);
		expect(passesTriState(map, null)).toBe(true);
		expect(passesTriState(map, undefined)).toBe(true);
		expect(passesTriState(map, 'u1')).toBe(false);
	});

	it('excluding NONE hides only the rows without a value', () => {
		const map = parseTriState(`!${NONE}`, ['u1', NONE]);
		expect(passesTriState(map, null)).toBe(false);
		expect(passesTriState(map, 'u1')).toBe(true);
	});

	it('an unknown row value: excluded while something is included, shown otherwise', () => {
		expect(passesTriState(parseTriState('u1', ['u1']), 'new')).toBe(false);
		expect(passesTriState(parseTriState('!u1', ['u1']), 'new')).toBe(true);
	});
});

describe('describeTriState', () => {
	it('all / only / except', () => {
		expect(describeTriState(parseTriState(null, STATUSES))).toEqual({ mode: 'all' });
		expect(describeTriState(parseTriState('OPEN,~REVIEWING', STATUSES))).toEqual({
			mode: 'only',
			values: ['OPEN', 'REVIEWING']
		});
		expect(describeTriState(parseTriState('!CLOSED', STATUSES))).toEqual({
			mode: 'except',
			values: ['CLOSED']
		});
	});
});
