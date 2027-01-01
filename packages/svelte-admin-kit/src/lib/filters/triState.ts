// A filter in which every value is Default, Include or Exclude, and its text for the address of a page.
//
// THE RULE is one line: a row is shown unless its value is EXCLUDED. Include and Default both show.
// "Include" is a shortcut: the first one excludes every other value in one click ("only this"), and
// after that any of them can go back to Default, and shows again.
//
// The text is a list with commas:
//
//   X    include          !X   exclude          ~X   default, said on purpose
//
// While any value is included, every value that the text does not name is excluded. So a link stays
// short, a value that is added later behaves like those left out, and one plain value means "only
// this". With no include a value that is not named is Default.
//
// No Svelte and no browser: a server can read the same text.

export type TriState = 'default' | 'include' | 'exclude';

/** Stands for "this row has no value". */
export const NONE = '_none';

const SEPARATOR = ',';
const EXCLUDE_PREFIX = '!';
const DEFAULT_PREFIX = '~';

/**
 * The full state of one filter: an entry for every offered value, plus any
 * value that the text names and nobody offers any more: kept, so that it can be
 * shown and cleared.
 */
export type TriStateMap = ReadonlyMap<string, TriState>;

/** Read one parameter's raw value against the values the control offers. */
export function parseTriState(raw: string | null, allValues: readonly string[]): TriStateMap {
	const explicit = new Map<string, TriState>();
	for (const piece of (raw ?? '').split(SEPARATOR)) {
		const token = piece.trim();
		if (!token) continue;
		if (token.startsWith(EXCLUDE_PREFIX)) {
			const value = token.slice(1);
			if (value) explicit.set(value, 'exclude');
		} else if (token.startsWith(DEFAULT_PREFIX)) {
			const value = token.slice(1);
			if (value) explicit.set(value, 'default');
		} else {
			explicit.set(token, 'include');
		}
	}
	const anyInclude = [...explicit.values()].includes('include');
	const unmentioned: TriState = anyInclude ? 'exclude' : 'default';

	const map = new Map<string, TriState>();
	for (const value of allValues) map.set(value, explicit.get(value) ?? unmentioned);
	for (const [value, state] of explicit) if (!map.has(value)) map.set(value, state);
	return map;
}

/**
 * The canonical parameter value for `map`, or `null` when nothing is filtered
 * (leave the parameter out then).
 */
export function serializeTriState(map: TriStateMap): string | null {
	const entries = [...map];
	const includes = entries.filter(([, s]) => s === 'include').map(([v]) => v);
	if (includes.length > 0) {
		// Exclusions are implied; only the deliberate Defaults need saying.
		const defaults = entries.filter(([, s]) => s === 'default').map(([v]) => DEFAULT_PREFIX + v);
		return [...includes, ...defaults].join(SEPARATOR);
	}
	const excludes = entries.filter(([, s]) => s === 'exclude').map(([v]) => EXCLUDE_PREFIX + v);
	return excludes.length > 0 ? excludes.join(SEPARATOR) : null;
}

export function hasInclude(map: TriStateMap): boolean {
	for (const state of map.values()) if (state === 'include') return true;
	return false;
}

/**
 * Set `value` to `next`.
 *
 * Two non-local moves, mirror images of each other:
 *
 * - The FIRST include (none yet) turns every Default value into Exclude —
 *   "only this". A further include adds to the shown set without touching
 *   anything else, so a value the user deliberately put back to Default is not
 *   silently excluded again by their next click.
 * - Taking away the LAST include (to Default or to Exclude) undoes that: every
 *   other value goes back to Default. Switched to Default that is "no filter";
 *   switched to Exclude it is "all except this one" — keeping the others
 *   excluded there would leave an empty list.
 */
export function applyTriState(map: TriStateMap, value: string, next: TriState): TriStateMap {
	const firstInclude = next === 'include' && !hasInclude(map);
	const lastInclude =
		next !== 'include' &&
		map.get(value) === 'include' &&
		[...map.values()].filter((s) => s === 'include').length === 1;
	const out = new Map<string, TriState>();
	for (const [v, state] of map) {
		if (v === value) out.set(v, next);
		else if (lastInclude) out.set(v, 'default');
		else out.set(v, firstInclude && state === 'default' ? 'exclude' : state);
	}
	if (!out.has(value)) out.set(value, next);
	return out;
}

/** Every value back to Default. */
export function clearTriState(map: TriStateMap): TriStateMap {
	return new Map([...map.keys()].map((v) => [v, 'default' as const]));
}

/**
 * Does a row whose value is `rowValue` pass? `null`/`undefined`/'' is the
 * NONE entry. A value the map does not know is excluded while something is included, shown otherwise — the
 * same rule `parseTriState` applies to unmentioned values.
 */
export function passesTriState(map: TriStateMap, rowValue: string | null | undefined): boolean {
	const key = rowValue || NONE;
	const state = map.get(key) ?? (hasInclude(map) ? 'exclude' : 'default');
	return state !== 'exclude';
}

export type TriStateSummary =
	| { mode: 'all' }
	/** Something is included: `values` are the ones SHOWN (included + default). */
	| { mode: 'only'; values: string[] }
	/** Nothing included, something excluded: `values` are the excluded ones. */
	| { mode: 'except'; values: string[] };

/** What the filter is doing, for the closed trigger and the chip. */
export function describeTriState(map: TriStateMap): TriStateSummary {
	const entries = [...map];
	if (hasInclude(map)) {
		return { mode: 'only', values: entries.filter(([, s]) => s !== 'exclude').map(([v]) => v) };
	}
	const excluded = entries.filter(([, s]) => s === 'exclude').map(([v]) => v);
	return excluded.length > 0 ? { mode: 'except', values: excluded } : { mode: 'all' };
}
