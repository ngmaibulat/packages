import type { AnyExtension, Editor, Mark, Node } from '@tiptap/core';
import { mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import { SizedTable } from './tables.js';
import { TextAlignment } from './textAlign.js';
import { TextLook } from './textLook.js';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { Emoji, shortcodeToEmoji } from '@tiptap/extension-emoji';
import Mention, { type MentionOptions } from '@tiptap/extension-mention';
import Highlight from '@tiptap/extension-highlight';
import { Placeholder } from '@tiptap/extensions';
import type { SuggestionOptions } from '@tiptap/suggestion';
import { BlockCommands, ListKeysInCells } from './blockCommands.js';
import { Callout } from './callout.js';
import { ColoredCodeBlock, type CodeHighlighter } from './code.js';
import { RICHTEXT_LABEL_DEFAULTS } from './labels.js';
import { ListPaste } from './pasteLists.js';
import { ResizableImage } from './resizableImage.js';

// The ONE extension list shared by the client editor (RichTextEditor.svelte)
// and the server renderer (@siem/core's renderRichTextSafe via @tiptap/html) —
// both sides must agree on the schema or a document saved by one can't be
// rendered by the other. Suggestion popups (mention/emoji) are client-only
// concerns: generateHTML only reads the schema (renderHTML), never activates
// ProseMirror plugins, so the server simply omits those options.

// Every node/mark type a stored document may contain — the validation
// allowlist used by @siem/core's parseRichTextDoc. Update BOTH lists when
// adding an extension.
export const RICHTEXT_NODE_TYPES = [
	'doc',
	'paragraph',
	'text',
	'hardBreak',
	'heading',
	'blockquote',
	'codeBlock',
	'horizontalRule',
	'bulletList',
	'orderedList',
	'listItem',
	'taskList',
	'taskItem',
	'table',
	'tableRow',
	'tableCell',
	'tableHeader',
	'details',
	'detailsSummary',
	'detailsContent',
	'emoji',
	'callout',
	'image',
	'mention'
] as const;

export const RICHTEXT_MARK_TYPES = [
	'bold',
	'italic',
	'strike',
	'underline',
	'code',
	'link',
	'highlight',
	'superscript',
	'subscript',
	'textColor'
] as const;

/**
 * The highlight marker colours, as palette KEYS. A stored document carries the
 * key (`data-hl="yellow"`), never CSS: the colour each key paints is decided by
 * the stylesheet (light and dark), and a consumer's sanitizer can allowlist
 * exactly these values instead of parsing `style`. Order = palette order.
 */
export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink', 'orange'] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export function isHighlightColor(value: unknown): value is HighlightColor {
	return (HIGHLIGHT_COLORS as readonly unknown[]).includes(value);
}

/**
 * Light-theme marker colours as literal hex — for a consumer that must inline
 * them where no stylesheet reaches (an HTML email). The same values are the
 * light fallbacks of the `--sak-hl-*` tokens in richtext.css.
 */
export const HIGHLIGHT_HEX: Record<HighlightColor, string> = {
	yellow: '#fef08a',
	green: '#bbf7d0',
	blue: '#bfdbfe',
	pink: '#fbcfe8',
	orange: '#fed7aa'
};

// Exact same pill markup the markdown renderer emits for "@[Name](id)"
// (packages/core/src/sanitizeMarkdown.ts's mentionExtension) — the two
// content formats must be visually indistinguishable where they meet (comment
// threads mixing legacy markdown and new rich-text entries).
export const MENTION_PILL_CLASS =
	'rounded-full bg-indigo-100 px-1.5 py-0.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-900';

// Which directory a mention's id belongs to, and therefore which profile route
// the pill links to. A plain string union rather than anything domain-shaped:
// this package must stay app-agnostic, and the two route bases below are the
// same hardcoded-app-path exception sanitizeMarkdown.ts already carries.
export const MENTION_ROUTE_BASE: Record<string, string> = {
	engineer: '/engineers',
	user: '/users'
};

/**
 * How one mention `kind` renders: where it links, what precedes the label, and
 * which classes the anchor wears. A person is a pill with `@`; a consumer can
 * add kinds that are not people at all — a link to a record, say — by passing
 * `mentionKinds` to `buildRichtextExtensions` (and the same map to
 * RichTextEditor, so the editor and the server renderer agree).
 */
export interface MentionKindStyle {
	routeBase: string;
	/** Text before the label, e.g. '@' for a person or 'SRC:' for a record. */
	prefix: string;
	/** Anchor classes; defaults to MENTION_PILL_CLASS. */
	className?: string;
}

// A record link reads as a link, not as a person: blue and underlined.
export const ENTITY_LINK_CLASS =
	'font-medium text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900 dark:text-blue-300 dark:decoration-blue-700 dark:hover:text-blue-200';

export const DEFAULT_MENTION_KINDS: Record<string, MentionKindStyle> = {
	engineer: { routeBase: MENTION_ROUTE_BASE.engineer, prefix: '@' },
	user: { routeBase: MENTION_ROUTE_BASE.user, prefix: '@' }
};

/** Absent/unknown kind means engineer — every mention stored before FR-81. */
function mentionStyle(kinds: Record<string, MentionKindStyle>, kind: unknown): MentionKindStyle {
	return kinds[String(kind)] ?? kinds.engineer ?? DEFAULT_MENTION_KINDS.engineer;
}

// Mention with pill rendering + round-trippable parseHTML. The node keeps
// tiptap's standard { id, label } attrs and adds `kind`, which decides the
// profile route. `kind` defaults to 'engineer' rather than being required, so
// a document written before FR-81 — where the attr simply doesn't exist —
// keeps rendering exactly as it did, with no migration over stored content.
const PillMention = Mention.extend<MentionOptions & { kinds: Record<string, MentionKindStyle> }>({
	addOptions() {
		return {
			...this.parent!(),
			kinds: DEFAULT_MENTION_KINDS
		};
	},
	addAttributes() {
		return {
			...this.parent?.(),
			kind: {
				default: 'engineer',
				parseHTML: (element: HTMLElement) => element.getAttribute('data-kind') ?? 'engineer',
				renderHTML: (attributes: Record<string, unknown>) => ({
					'data-kind': String(attributes.kind ?? 'engineer')
				})
			}
		};
	},
	parseHTML() {
		// Before the rule of a link, which takes every `a` with an address: a copied mention came back
		// as a link. 50 is the priority of a rule that names none.
		return [{ tag: 'a[data-type="mention"]', priority: 60 }];
	},
	renderHTML({ node, HTMLAttributes }) {
		const id = String(node.attrs.id ?? '');
		const label = String(node.attrs.label ?? '');
		const style = mentionStyle(this.options.kinds, node.attrs.kind);
		return [
			'a',
			mergeAttributes(HTMLAttributes, {
				'data-type': 'mention',
				'data-id': id,
				'data-label': label,
				'data-kind': String(node.attrs.kind ?? 'engineer'),
				href: `${style.routeBase}/${encodeURIComponent(id)}`,
				class: style.className ?? MENTION_PILL_CLASS
			}),
			`${style.prefix}${label}`
		];
	},
	renderText({ node }) {
		const style = mentionStyle(this.options.kinds, node.attrs.kind);
		return `${style.prefix}${String(node.attrs.label ?? node.attrs.id ?? '')}`;
	}
});

// Multicolour highlight restricted to HIGHLIGHT_COLORS. The stock extension
// stores any CSS colour and renders it as an inline `style`; this one keeps a
// palette key in `color` and renders `data-hl` + classes, so nothing a user
// pastes can smuggle CSS through, and the theme decides the actual paint. An
// unknown or missing key (a pasted <mark>, a stock-extension document) falls
// back to the first palette colour rather than being dropped.
const PaletteHighlight = Highlight.extend({
	addAttributes() {
		return {
			color: {
				default: HIGHLIGHT_COLORS[0],
				parseHTML: (element: HTMLElement) => {
					const key = element.getAttribute('data-hl');
					return isHighlightColor(key) ? key : HIGHLIGHT_COLORS[0];
				},
				renderHTML: (attributes: Record<string, unknown>) => {
					const key = isHighlightColor(attributes.color) ? attributes.color : HIGHLIGHT_COLORS[0];
					return { 'data-hl': key, class: `rt-hl rt-hl-${key}` };
				}
			}
		};
	}
}).configure({ multicolor: true });

// Emoji that always renders the plain unicode character. The stock extension
// falls back to a jsdelivr CDN <img> whenever it can't prove native emoji
// support — which is "always" during server-side rendering (happy-dom has no
// canvas), and an external CDN is a non-starter for air-gapped deployments
// anyway. Every target browser renders unicode emoji natively.
const PlainEmoji = Emoji.extend({
	renderHTML({ node, HTMLAttributes }) {
		const name = String(node.attrs.name ?? '');
		const item = shortcodeToEmoji(name, this.options.emojis);
		return [
			'span',
			mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
				'data-type': 'emoji',
				'data-name': name
			}),
			item?.emoji ?? `:${name}:`
		];
	}
});

export interface RichtextKitOptions {
	/** Editor placeholder text (client-only; inert for server rendering). */
	placeholder?: string;
	/** Client-only @-mention suggestion wiring (omit on the server). */
	mentionSuggestion?: Omit<SuggestionOptions, 'editor'>;
	/**
	 * Client-only extra mention triggers beside `@` — e.g. a `#` that searches
	 * records (see buildEntitySuggestion). Each needs its own `char`.
	 */
	extraMentionSuggestions?: Omit<SuggestionOptions, 'editor'>[];
	/**
	 * Render styles per mention kind, merged over DEFAULT_MENTION_KINDS. Pass
	 * the SAME map on the client and the server, or a stored mention renders
	 * one way in the editor and another in the read-only view.
	 */
	mentionKinds?: Record<string, MentionKindStyle>;
	/** Names of the button that opens and closes a collapsible section. */
	detailsLabels?: { expand: string; collapse: string };
	/** Client-only :emoji: suggestion wiring (omit on the server). */
	emojiSuggestion?: Omit<SuggestionOptions, 'editor'>;
	/**
	 * `false` leaves StarterKit's undo history out. A collaborative editor needs
	 * this: the Collaboration extension brings its own undo, and the two clash.
	 * Default `true`.
	 */
	undoRedo?: boolean;
	/** Client only: the colours of code. On the server the app colours the finished HTML. */
	codeHighlighter?: CodeHighlighter;
	/** Client only: `false` switches the shortcuts of the alignment off for the moment. */
	textAlignAllowed?: () => boolean;
}

// The checkbox of a rendered text is disabled: a box that can be ticked and
// saves nothing looks as if it worked. An app that stores the tick enables it;
// the n-th `li[data-type="taskItem"]` is the n-th taskItem of the document. The
// editor draws its own checkbox (a node view), so it is not affected.
const SavedTaskItem = TaskItem.extend({
	renderHTML({ node, HTMLAttributes }) {
		return [
			'li',
			mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, { 'data-type': this.name }),
			[
				'label',
				[
					'input',
					{ type: 'checkbox', disabled: 'disabled', checked: node.attrs.checked ? 'checked' : null }
				],
				['span']
			],
			['div', 0]
		];
	}
});

const DETAILS_LABELS = {
	expand: RICHTEXT_LABEL_DEFAULTS.detailsExpand,
	collapse: RICHTEXT_LABEL_DEFAULTS.detailsCollapse
};

function buildMention(options: RichtextKitOptions): AnyExtension {
	const kinds = { ...DEFAULT_MENTION_KINDS, ...(options.mentionKinds ?? {}) };
	const suggestions = [
		options.mentionSuggestion,
		...(options.extraMentionSuggestions ?? [])
	].filter((s): s is Omit<SuggestionOptions, 'editor'> => Boolean(s));
	// tiptap's Mention takes `suggestions` (plural) for several trigger chars;
	// with none, the node is schema-only (the server renderer's case).
	return suggestions.length > 0
		? PillMention.configure({ kinds, suggestions })
		: PillMention.configure({ kinds });
}

/** The keys set the kind. tiptap's own ones make a heading a paragraph again at the second press. */
function headingKeys(this: { editor: Editor }) {
	return Object.fromEntries(
		([1, 2, 3, 4, 5, 6] as const).map((level) => [
			`Mod-Alt-${level}`,
			() => this.editor.commands.setHeading({ level })
		])
	);
}

/**
 * Inline code has no other look of ours. tiptap says "no other mark at all", which also refuses
 * the marks an app adds: text in code could not carry a comment or a suggestion.
 */
const RichtextStarterKit = StarterKit.extend({
	addExtensions() {
		const looks = RICHTEXT_MARK_TYPES.join(' ');
		return (this.parent?.() ?? []).map((extension) =>
			extension.name === 'code'
				? (extension as Mark).extend({ excludes: looks })
				: extension.name === 'heading'
					? (extension as Node).extend({ addKeyboardShortcuts: headingKeys })
					: extension
		);
	}
});

export function buildRichtextExtensions(options: RichtextKitOptions = {}): AnyExtension[] {
	const extensions: AnyExtension[] = [
		RichtextStarterKit.configure({
			// The editor never navigates on link click; rendered read-only views
			// (renderRichTextSafe output) are plain anchors and navigate normally.
			link: { openOnClick: false, defaultProtocol: 'https' },
			codeBlock: false,
			...(options.undoRedo === false ? { undoRedo: false as const } : {})
		}),
		ColoredCodeBlock.configure({
			enableTabIndentation: true,
			tabSize: 2,
			highlight: options.codeHighlighter ?? null
		}),
		SizedTable.configure({ resizable: false }),
		TableKit.configure({ table: false }),
		TextAlignment.configure({ allowed: options.textAlignAllowed }),
		TaskList,
		SavedTaskItem.configure({ nested: true }),
		Details.configure({
			renderToggleButton: ({ element, isOpen }) => {
				const { expand, collapse } = options.detailsLabels ?? DETAILS_LABELS;
				element.setAttribute('aria-label', isOpen ? collapse : expand);
				element.setAttribute('aria-expanded', String(isOpen));
			}
		}),
		DetailsSummary,
		DetailsContent,
		Callout,
		ListKeysInCells,
		BlockCommands,
		ListPaste,
		ResizableImage,
		PaletteHighlight,
		TextLook,
		options.emojiSuggestion
			? PlainEmoji.configure({ enableEmoticons: false, suggestion: options.emojiSuggestion })
			: PlainEmoji.configure({ enableEmoticons: false }),
		buildMention(options)
	];

	if (options.placeholder) {
		extensions.push(Placeholder.configure({ placeholder: options.placeholder }));
	}

	return extensions;
}
