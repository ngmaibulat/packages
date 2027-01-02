// Framework-agnostic rich-text kit (no Svelte imports): the shared tiptap
// extension list + node/mark allowlists, consumed by both the client editor
// (see ./RichTextEditor.svelte, exported via the separate ./richtext-editor
// subpath so Monaco and tiptap never co-load) and @siem/core's server-side
// renderRichTextSafe.
export {
	buildRichtextExtensions,
	RICHTEXT_NODE_TYPES,
	RICHTEXT_MARK_TYPES,
	MENTION_PILL_CLASS,
	ENTITY_LINK_CLASS,
	DEFAULT_MENTION_KINDS,
	HIGHLIGHT_COLORS,
	HIGHLIGHT_HEX,
	isHighlightColor,
	type HighlightColor,
	type MentionKindStyle,
	type RichtextKitOptions
} from './extensions.js';
export { Callout, CALLOUT_KINDS, type CalloutKind } from './callout.js';
export { normalizeLinkHref } from './linkHref.js';
export {
	captionOf,
	IMAGE_PLACES,
	IMAGE_TEXT_MAX,
	placeOf,
	ResizableImage,
	type ImagePlace
} from './resizableImage.js';
export {
	isTextColor,
	LOOK_MARKS,
	TEXT_COLOR_HEX,
	TEXT_COLORS,
	type TextColorName
} from './textLook.js';
export { columnShares } from './tableWidths.js';
export {
	COLUMN_LAYOUTS,
	COLUMN_LAYOUT_NAMES,
	columnLayout,
	isColumnLayout,
	type ColumnLayout
} from './columns.js';
export { isPropertiesTable, PROPERTIES_LAYOUT, PROPERTY_SHARES } from './properties.js';
export { TABLE_CAPTION_MAX, tableCaptionOf } from './tables.js';
export { REF_ID } from './refId.js';
export type { CodeHighlighter, CodeLanguage, CodeToken } from './code.js';
export { withoutDefaults, type TextAlign } from './textAlign.js';
