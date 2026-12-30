import type { Snippet } from 'svelte';
import type { ComboboxFilter, ComboboxItem } from './combobox';

/** What both forms of Combobox take. */
export type ComboboxCommon = {
	/** At most this many rows are drawn. */
	cap?: number;
	/** Receives how many matches were not drawn. */
	moreResults?: (hidden: number) => string;
	/** A row's content (default: label, badge, sublabel). */
	option?: Snippet<[ComboboxItem]>;
	/** Name and placeholder of the search box. */
	searchLabel: string;
	emptyLabel: string;
	label?: string;
	help?: string;
	error?: string;
	/** What the field says while nothing is chosen. */
	placeholder?: string;
	required?: boolean;
	disabled?: boolean;
	id?: string;
	size?: 'sm' | 'md';
	/** Lands on the field, as does any other attribute. */
	class?: string;
	fieldClass?: string;
	/** For a field without a visible `label`. */
	'aria-label'?: string;
};

/** Finds the items. `signal` aborts an old call; it must throw when it fails. */
export type ComboboxSearch = (
	query: string,
	signal: AbortSignal
) => Promise<readonly ComboboxItem[]>;

export type ComboboxLocal = {
	items: readonly ComboboxItem[];
	filter?: ComboboxFilter;
	search?: undefined;
	loadingLabel?: undefined;
	errorLabel?: undefined;
};
export type ComboboxRemote = {
	/** Called on opening and after typing. */
	search: ComboboxSearch;
	loadingLabel: string;
	errorLabel: string;
	items?: undefined;
	filter?: undefined;
};

export type ComboboxOneProps = ComboboxCommon & {
	multiple?: false;
	/** The chosen item's id; `''` is nothing chosen. */
	value?: string | null;
	/** The label of a value that is not among the items, such as a deactivated person. */
	selectedLabel?: string | null;
	/** Adds a first row that clears the value. */
	noneLabel?: string;
	/** The button's content for the chosen item (default: its label). */
	selectedOption?: Snippet<[ComboboxItem]>;
	/** Submits the id with the form. */
	name?: string;
	/** `bare`: only the layout and the chevron; `class` supplies the look. */
	variant?: 'field' | 'bare';
	/** After the value has changed, in the form as well. `item` is `null` for "none". */
	onchange?: (id: string, item: ComboboxItem | null) => void;
} & (ComboboxLocal | ComboboxRemote);

/** `locked`: it cannot be taken away here. Say why in `help`. */
export type ComboboxChosen = { id: string; label: string; locked?: boolean };

export type ComboboxManyProps = ComboboxCommon & {
	multiple: true;
	/** The ids in the order they were chosen. */
	value?: string[];
	/** Names of chosen ids that are not among the items or the present results. */
	selectedItems?: readonly ComboboxChosen[];
	/** At most this many. Then the list does not open, and `maxNote` says why. */
	max?: number;
	maxNote?: string;
	/** Names the ✕ of a chip. */
	removeLabel: (label: string) => string;
	/** Submits one field for each value. */
	name?: string;
	/** After the value has changed. `items` has the names of all the chosen. */
	onchange?: (ids: string[], items: ComboboxItem[]) => void;
} & (ComboboxLocal | (ComboboxRemote & { retryLabel: string }));
