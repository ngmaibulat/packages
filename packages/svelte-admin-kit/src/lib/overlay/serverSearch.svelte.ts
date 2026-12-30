import type { MultiSelectItem } from './multiSelect';

export type SearchItems = (
	query: string,
	signal: AbortSignal
) => Promise<readonly MultiSelectItem[]>;

/**
 * A list that a server finds. One search at a time: a new text stops the timer or the request, and
 * an answer that arrives anyway is dropped. Call it while the component is set up.
 */
export function serverSearch(
	options: () => { search: SearchItems | undefined; active: boolean; query: string }
) {
	let found = $state.raw<readonly MultiSelectItem[]>([]);
	let status = $state<'ready' | 'loading' | 'failed'>('ready');
	let attempt = $state(0);
	const search = $derived(options().search);
	const active = $derived(options().active);
	const query = $derived(options().query);

	let at = '';
	let begun = false;
	$effect(() => {
		if (!active || !search) {
			begun = false;
			return;
		}
		void attempt;
		const find = search;
		const wanted = query;
		// At once on opening and on «repeat»; after typing it waits for the next letter.
		const wait = begun && wanted !== at ? 250 : 0;
		if (!begun) found = [];
		begun = true;
		at = wanted;
		status = 'loading';
		const controller = new AbortController();
		const run = async () => {
			try {
				const answer = await find(wanted, controller.signal);
				if (controller.signal.aborted) return;
				found = answer;
				status = 'ready';
			} catch {
				if (controller.signal.aborted) return;
				found = [];
				status = 'failed';
			}
		};
		const timer = setTimeout(() => void run(), wait);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});

	return {
		get found() {
			return found;
		},
		get status() {
			return status;
		},
		retry: () => void attempt++
	};
}
