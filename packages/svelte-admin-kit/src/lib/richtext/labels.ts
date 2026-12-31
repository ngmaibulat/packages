// UI strings for the rich-text editor chrome. The package stays
// translator-free (same as the rest of the kit): English defaults live here,
// and the consuming app overrides them via the `labels` prop from its own
// i18n catalogs (siem-tracker: the `richtext.*` namespace).

export const RICHTEXT_LABEL_DEFAULTS = {
	bold: 'Bold',
	italic: 'Italic',
	strike: 'Strikethrough',
	inlineCode: 'Inline code',
	highlight: 'Highlight',
	highlightRemove: 'Remove highlight',
	highlightYellow: 'Yellow',
	highlightGreen: 'Green',
	highlightBlue: 'Blue',
	highlightPink: 'Pink',
	highlightOrange: 'Orange',
	heading1: 'Heading 1',
	heading2: 'Heading 2',
	heading3: 'Heading 3',
	heading4: 'Heading 4',
	heading5: 'Heading 5',
	heading6: 'Heading 6',
	/** The list of kinds in the toolbar, and its first line. */
	blockKind: 'Kind of text',
	blockText: 'Text',
	bulletList: 'Bullet list',
	orderedList: 'Numbered list',
	taskList: 'Task list',
	blockquote: 'Quote',
	codeBlock: 'Code block',
	table: 'Table',
	/** The line of tools of the table around the cursor. */
	tableTools: 'Table tools',
	tableInsert: 'Insert table',
	tableInsertButton: 'Insert',
	tableRows: 'Rows',
	tableColumns: 'Columns',
	tableRowAbove: 'Insert row above',
	tableRowBelow: 'Insert row below',
	tableRowDelete: 'Delete row',
	tableColumnLeft: 'Insert column on the left',
	tableColumnRight: 'Insert column on the right',
	tableColumnDelete: 'Delete column',
	tableCellsMerge: 'Merge cells',
	tableCellSplit: 'Split cell',
	tableHeaderRow: 'Header row',
	tableHeaderColumn: 'Header column',
	tableWidth: 'Width, %',
	tableDelete: 'Delete table',
	tableRowMenu: 'Row',
	tableColumnMenu: 'Column',
	alignLeft: 'Align left',
	alignCenter: 'Align centre',
	alignRight: 'Align right',
	link: 'Link',
	linkPrompt: 'Link URL',
	linkInvalid: 'This is not a valid link',
	image: 'Image',
	/** The line of tools of the selected picture. */
	imageTools: 'Picture',
	imageDescription: 'Description',
	imageDescriptionHelp:
		'For people who do not see the picture. Say what matters in it, not “picture” or “diagram”.',
	imageDecorative: 'The picture is only for decoration',
	imageDecorativeHelp: 'A screen reader leaves it out. It needs no description.',
	imageCaption: 'Caption',
	imageCaptionHelp: 'Stands under the picture, on the page and in files.',
	imageDone: 'Done',
	imageCancel: 'Cancel',
	callout: 'Callout',
	details: 'Collapsible section',
	detailsSummaryPlaceholder: 'Summary',
	detailsExpand: 'Expand section',
	detailsCollapse: 'Collapse section',
	horizontalRule: 'Divider',
	undo: 'Undo',
	redo: 'Redo',
	uploading: 'Uploading…',
	imageUploadFailed: 'Image upload failed',
	imageUploadDisabled: 'Image upload is not configured',
	slashHint: 'Type / for commands, @ to mention, : for emoji',
	noResults: 'No results',
	/** Accessible names of the text box and of the toolbar above it. */
	editor: 'Rich text',
	toolbar: 'Formatting',
	contentError: 'This text cannot be displayed, so it cannot be edited here.'
} as const;

export type RichtextLabelKey = keyof typeof RICHTEXT_LABEL_DEFAULTS;
export type RichtextLabels = Record<RichtextLabelKey, string>;

export function resolveRichtextLabels(overrides?: Partial<RichtextLabels>): RichtextLabels {
	return { ...RICHTEXT_LABEL_DEFAULTS, ...overrides };
}
