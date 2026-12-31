import { Editor, Extension, type Range } from '@tiptap/core';
import type { EditorState } from '@tiptap/pm/state';
import { Suggestion, type SuggestionOptions, type SuggestionProps } from '@tiptap/suggestion';
import { emojis, type EmojiItem } from '@tiptap/extension-emoji';
import { FloatingSuggestionMenu, type SuggestionMenuItem } from './suggestionMenu.js';
import { richtextIcons, type RichtextIconName } from './icons.js';
import { insertDetails } from './editorActions.js';
import { canInsertColumns, insertColumns } from './columns.js';
import type { RichtextLabels } from './labels.js';

// The three suggestion popups (@ mention, : emoji, / slash commands), all
// driven by tiptap's Suggestion utility through one shared FloatingSuggestionMenu.
// Client-only — the server renderer never passes these (see extensions.ts).

// Adapts the Suggestion lifecycle callbacks to the menu. `toMenuItem` shapes a
// suggestion item for display; picking an item calls the suggestion's own
// command with it.
function menuRender<Item>(
	menu: FloatingSuggestionMenu<SuggestionMenuItem & { source: Item }>,
	toMenuItem: (item: Item, index: number) => SuggestionMenuItem
): SuggestionOptions<Item>['render'] {
	let latest: SuggestionProps<Item> | null = null;
	const shape = (items: Item[]) =>
		items.map((item, index) => ({ ...toMenuItem(item, index), source: item }));
	return () => ({
		onStart: (props) => {
			latest = props;
			// props.editor.view.dom is the contenteditable itself — the menu walks
			// up from it to find an open <dialog> host. See suggestionMenu.ts's
			// header for why the mount point matters.
			menu.open(
				shape(props.items),
				props.clientRect?.() ?? null,
				(picked) => latest?.command(picked.source),
				props.editor.view.dom
			);
		},
		onUpdate: (props) => {
			latest = props;
			menu.update(shape(props.items), props.clientRect?.() ?? null);
		},
		onKeyDown: ({ event }) => menu.handleKeyDown(event),
		onExit: () => menu.close()
	});
}

/**
 * Whether a menu may open here. `node` is what it inserts, when that has to fit
 * into the block. Supplying `allow` replaces tiptap's own check, so it is
 * repeated here. Never in code: `/etc` in a code block is a path, and Enter
 * would replace the block.
 */
export function suggestionAllowed(state: EditorState, range: Range, node?: string): boolean {
	const { parent } = state.doc.resolve(range.from);
	if (parent.type.spec.code) return false;
	if (node) {
		const type = state.schema.nodes[node];
		if (!type || !parent.type.contentMatch.matchType(type)) return false;
	}
	const marks = state.storedMarks ?? state.selection.$from.marks();
	return !marks.some((mark) => mark.type.spec.code);
}

export interface MentionCandidate {
	id: string;
	name: string;
	/**
	 * Which directory `id` belongs to — see MENTION_ROUTE_BASE in extensions.ts.
	 * Optional, and omitting it means 'engineer', so a caller that only has
	 * engineers to offer needs no change.
	 */
	kind?: string;
}

// getCandidates is a closure (not a snapshot) so the list follows the
// component's reactive mentionCandidates prop.
export function buildMentionSuggestion(
	getCandidates: () => MentionCandidate[],
	labels: RichtextLabels
): Omit<SuggestionOptions<MentionCandidate>, 'editor'> {
	const menu = new FloatingSuggestionMenu<SuggestionMenuItem & { source: MentionCandidate }>(
		labels.noResults
	);
	return {
		char: '@',
		allow: ({ state, range }) => suggestionAllowed(state, range, 'mention'),
		items: ({ query }) => {
			const q = query.toLowerCase();
			return getCandidates()
				.filter((c) => c.name.toLowerCase().includes(q))
				.slice(0, 8);
		},
		command: ({ editor, range, props }) => {
			editor
				.chain()
				.focus()
				.insertContentAt(range, [
					{
						type: 'mention',
						attrs: { id: props.id, label: props.name, kind: props.kind ?? 'engineer' }
					},
					{ type: 'text', text: ' ' }
				])
				.run();
		},
		render: menuRender(menu, (c) => ({ key: c.id, label: c.name, adornment: '@' }))
	};
}

/**
 * A second mention trigger whose candidates come from an ASYNC search rather
 * than a preloaded list — for linking records (a ticket, a host, a document)
 * that are far too many to ship with the page. The consumer decides what is
 * searchable and what each `kind` renders as (see `mentionKinds`); this only
 * runs the search and inserts the picked item as a mention node.
 *
 * `adornmentFor` labels each row in the popup (e.g. 'SRC:' / 'BUG:'), so a
 * mixed result list says what each hit is.
 */
export function buildEntitySuggestion(
	search: (query: string) => Promise<MentionCandidate[]>,
	labels: RichtextLabels,
	options: { char?: string; adornmentFor?: (candidate: MentionCandidate) => string } = {}
): Omit<SuggestionOptions<MentionCandidate>, 'editor'> {
	const menu = new FloatingSuggestionMenu<SuggestionMenuItem & { source: MentionCandidate }>(
		labels.noResults
	);
	// Only the latest query's answer may land: a slow response for "pro" must
	// not overwrite the list already shown for "proxy".
	let seq = 0;
	return {
		char: options.char ?? '[[',
		// A '#' trigger must not fire at the start of a paragraph, where '#' is
		// the markdown heading shortcut ("# " → h1). The default '[[' has no
		// such meaning and works anywhere.
		// Nor inside a code block, where '[[' is bash's `[[ -f x ]]`.
		allow: ({ state, range }) => {
			if (!suggestionAllowed(state, range, 'mention')) return false;
			return (options.char ?? '[[') !== '#' || range.from > state.doc.resolve(range.from).start();
		},
		items: async ({ query }) => {
			const mine = ++seq;
			try {
				const found = await search(query);
				return mine === seq ? found.slice(0, 12) : [];
			} catch {
				return [];
			}
		},
		command: ({ editor, range, props }) => {
			editor
				.chain()
				.focus()
				.insertContentAt(range, [
					{
						type: 'mention',
						attrs: { id: props.id, label: props.name, kind: props.kind ?? 'engineer' }
					},
					{ type: 'text', text: ' ' }
				])
				.run();
		},
		render: menuRender(menu, (c) => ({
			key: `${c.kind ?? ''}:${c.id}`,
			label: c.name,
			adornment: options.adornmentFor?.(c) ?? options.char ?? '[['
		}))
	};
}

export function buildEmojiSuggestion(
	labels: RichtextLabels
): Omit<SuggestionOptions<EmojiItem>, 'editor'> {
	const menu = new FloatingSuggestionMenu<SuggestionMenuItem & { source: EmojiItem }>(
		labels.noResults
	);
	return {
		char: ':',
		allow: ({ state, range }) => suggestionAllowed(state, range, 'emoji'),
		items: ({ query }) => {
			const q = query.toLowerCase();
			if (q.length < 2) return [];
			return emojis
				.filter(
					(e) => e.shortcodes.some((s) => s.includes(q)) || e.tags.some((tag) => tag.includes(q))
				)
				.slice(0, 8);
		},
		command: ({ editor, range, props }) => {
			editor.chain().focus().deleteRange(range).setEmoji(props.shortcodes[0]).run();
		},
		render: menuRender(menu, (e) => ({
			key: e.name,
			label: e.shortcodes[0] ?? e.name,
			adornment: e.emoji ?? ''
		}))
	};
}

export interface SlashCommandItem {
	key: string;
	label: string;
	/** Name in `richtextIcons` — the same drawing the toolbar uses. */
	icon: RichtextIconName;
	run: (editor: Editor, range: Range) => void;
	/** Left out of the menu where it could do nothing. */
	allowed?: (editor: Editor) => boolean;
}

export interface SlashActions {
	/** Ask for an address and insert the link (the component owns the prompt UI). */
	addLink: () => void;
	/** Ask for the size and insert a table. */
	addTable: () => void;
	/** Open the image file picker (no-op when uploads are disabled). */
	pickImage: () => void;
}

/** Text beside text: offered only where the app shows it (`columns` of the editor). */
export const columnsItem = (labels: RichtextLabels): SlashCommandItem => ({
	key: 'columns',
	label: labels.columns,
	icon: 'columnsTwo',
	allowed: canInsertColumns,
	run: (editor, range) => {
		editor.chain().focus().deleteRange(range).run();
		insertColumns(editor, 'two');
	}
});

export function buildSlashItems(labels: RichtextLabels, actions: SlashActions): SlashCommandItem[] {
	// Mirrors monacoSetup.ts's SLASH_COMMANDS (/table /code /quote /checklist
	// /list /link /hr) plus the rich-only blocks.
	return [
		{
			key: 'table',
			label: labels.table,
			icon: 'table',
			run: (editor, range) => {
				editor.chain().focus().deleteRange(range).run();
				actions.addTable();
			}
		},
		{
			key: 'code',
			label: labels.codeBlock,
			icon: 'codeBlock',
			run: (editor, range) => editor.chain().focus().deleteRange(range).toggleCodeBlock().run()
		},
		{
			key: 'quote',
			label: labels.blockquote,
			icon: 'blockquote',
			run: (editor, range) => editor.chain().focus().deleteRange(range).toggleBlockquote().run()
		},
		{
			key: 'checklist',
			label: labels.taskList,
			icon: 'taskList',
			run: (editor, range) => editor.chain().focus().deleteRange(range).toggleTaskList().run()
		},
		{
			key: 'list',
			label: labels.bulletList,
			icon: 'bulletList',
			run: (editor, range) => editor.chain().focus().deleteRange(range).toggleBulletList().run()
		},
		{
			key: 'orderedList',
			label: labels.orderedList,
			icon: 'orderedList',
			run: (editor, range) => editor.chain().focus().deleteRange(range).toggleOrderedList().run()
		},
		{
			key: 'link',
			label: labels.link,
			icon: 'link',
			run: (editor, range) => {
				editor.chain().focus().deleteRange(range).run();
				actions.addLink();
			}
		},
		{
			key: 'hr',
			label: labels.horizontalRule,
			icon: 'horizontalRule',
			run: (editor, range) => editor.chain().focus().deleteRange(range).setHorizontalRule().run()
		},
		{
			key: 'callout',
			label: labels.callout,
			icon: 'callout',
			run: (editor, range) =>
				editor.chain().focus().deleteRange(range).setCallout({ kind: 'info' }).run()
		},
		{
			key: 'details',
			label: labels.details,
			icon: 'details',
			run: (editor, range) => {
				editor.chain().focus().deleteRange(range).run();
				insertDetails(editor);
			}
		},
		{
			key: 'image',
			label: labels.image,
			icon: 'image',
			run: (editor, range) => {
				editor.chain().focus().deleteRange(range).run();
				actions.pickImage();
			}
		}
	];
}

/** A line of the "/" menu that the app adds. */
export interface AppSlashItem {
	/** Found by its beginning, like `/table`; and by any part of `label`. */
	key: string;
	label: string;
	icon: RichtextIconName;
	/** The typed `/…` is gone already, and the cursor stands in its place. */
	run: () => void;
}

export function buildSlashExtension(
	labels: RichtextLabels,
	actions: SlashActions,
	/** Asked at every opening, so that the list can follow the state of the app. */
	appItems: () => readonly AppSlashItem[] = () => [],
	columns: () => boolean = () => false
): Extension {
	const ownItems = buildSlashItems(labels, actions);
	const forColumns = columnsItem(labels);
	const allItems = (): SlashCommandItem[] => [
		...ownItems,
		...(columns() ? [forColumns] : []),
		...appItems().map((item) => ({
			...item,
			run: (editor: Editor, range: Range) => {
				editor.chain().focus().deleteRange(range).run();
				item.run();
			}
		}))
	];
	const menu = new FloatingSuggestionMenu<SuggestionMenuItem & { source: SlashCommandItem }>(
		labels.noResults
	);
	return Extension.create({
		name: 'slashCommands',
		addProseMirrorPlugins() {
			return [
				Suggestion<SlashCommandItem>({
					editor: this.editor,
					char: '/',
					// The title of a section takes no blocks: they would land outside it.
					allow: ({ state, range }) =>
						suggestionAllowed(state, range) &&
						state.doc.resolve(range.from).parent.type.name !== 'detailsSummary',
					items: ({ query, editor }) => {
						const q = query.toLowerCase();
						return allItems().filter(
							(item) =>
								(item.key.startsWith(q) || item.label.toLowerCase().includes(q)) &&
								(item.allowed?.(editor) ?? true)
						);
					},
					command: ({ editor, range, props }) => props.run(editor, range),
					render: menuRender(menu, (item) => ({
						key: item.key,
						label: item.label,
						adornmentSvg: richtextIcons[item.icon]
					}))
				})
			];
		}
	});
}
