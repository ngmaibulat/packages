export type PaletteItem = {
	key: string;
	label: string;
	/** More words that find it, such as the name in another language. */
	keywords?: string;
};
export type PaletteGroup<T extends PaletteItem = PaletteItem> = {
	key: string;
	label: string;
	items: readonly T[];
	/** A group of copies, such as "recently used": it is not searched, or everything would come twice. */
	repeats?: boolean;
};

const plain = (text: string) =>
	text.toLocaleLowerCase().replaceAll('ё', 'е').normalize('NFD').replace(/\p{M}/gu, '');

/** Whether every word of the query is somewhere in the text. */
export function matchesWords(query: string, ...texts: (string | undefined)[]): boolean {
	const all = plain(texts.filter(Boolean).join(' '));
	return plain(query)
		.split(/\s+/)
		.every((word) => all.includes(word));
}

/** What a query leaves. Without one: all of it. */
export function filterGroups<T extends PaletteItem>(
	groups: readonly PaletteGroup<T>[],
	query: string
): PaletteGroup<T>[] {
	if (!query.trim()) return groups.filter((g) => g.items.length > 0);
	return groups
		.filter((g) => !g.repeats)
		.map((g) => ({
			...g,
			items: g.items.filter((i) => matchesWords(query, i.label, i.keywords, g.label))
		}))
		.filter((g) => g.items.length > 0);
}
