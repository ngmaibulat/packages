import type { Editor } from '@tiptap/core';
import type { RichtextIconName } from './icons.js';
import type { RichtextLabelKey } from './labels.js';

// What can be done with a table, once for the tool line, the menus of the handles and
// the menu of a cell.

export const TABLE_ACTIONS = [
	'rowAbove',
	'rowBelow',
	'rowDelete',
	'columnLeft',
	'columnRight',
	'columnDelete',
	'cellsMerge',
	'cellSplit',
	'headerRow',
	'headerColumn',
	'tableDelete'
] as const;
export type TableAction = (typeof TABLE_ACTIONS)[number];

/**
 * Tools an app can switch off, each with the reason that is shown to the person.
 * `picture`: every tool of a picture that is in the text already. `columns`: the layout of
 * columns and "Remove columns". `properties`: adding and deleting properties. `code`: the language of a block of code.
 */
export type RichtextTool =
	| TableAction
	| 'columnWidth'
	| 'tableCaption'
	| 'columns'
	| 'properties'
	| 'code'
	| 'textAlign'
	| 'picture';
export type DisabledTools = Partial<Record<RichtextTool, string>>;

type Spec = {
	label: RichtextLabelKey;
	icon: RichtextIconName;
	/** Tools of one group stand together. */
	group: 'row' | 'column' | 'cell' | 'header' | 'table';
	danger?: boolean;
	command: (editor: Editor, check: boolean) => boolean;
};

const command =
	(
		name:
			| 'addRowBefore'
			| 'addRowAfter'
			| 'deleteRow'
			| 'addColumnBefore'
			| 'addColumnAfter'
			| 'deleteColumn'
			| 'mergeCells'
			| 'splitCell'
			| 'toggleHeaderRow'
			| 'toggleHeaderColumn'
			| 'deleteTable'
	) =>
	(editor: Editor, check: boolean) =>
		check ? editor.can()[name]() : editor.chain().focus()[name]().run();

export const TABLE_TOOLS: Record<TableAction, Spec> = {
	rowAbove: {
		label: 'tableRowAbove',
		icon: 'rowAbove',
		group: 'row',
		command: command('addRowBefore')
	},
	rowBelow: {
		label: 'tableRowBelow',
		icon: 'rowBelow',
		group: 'row',
		command: command('addRowAfter')
	},
	rowDelete: {
		label: 'tableRowDelete',
		icon: 'rowDelete',
		group: 'row',
		danger: true,
		command: command('deleteRow')
	},
	columnLeft: {
		label: 'tableColumnLeft',
		icon: 'columnLeft',
		group: 'column',
		command: command('addColumnBefore')
	},
	columnRight: {
		label: 'tableColumnRight',
		icon: 'columnRight',
		group: 'column',
		command: command('addColumnAfter')
	},
	columnDelete: {
		label: 'tableColumnDelete',
		icon: 'columnDelete',
		group: 'column',
		danger: true,
		command: command('deleteColumn')
	},
	cellsMerge: {
		label: 'tableCellsMerge',
		icon: 'cellsMerge',
		group: 'cell',
		command: command('mergeCells')
	},
	cellSplit: {
		label: 'tableCellSplit',
		icon: 'cellSplit',
		group: 'cell',
		command: command('splitCell')
	},
	headerRow: {
		label: 'tableHeaderRow',
		icon: 'headerRow',
		group: 'header',
		command: command('toggleHeaderRow')
	},
	headerColumn: {
		label: 'tableHeaderColumn',
		icon: 'headerColumn',
		group: 'header',
		command: command('toggleHeaderColumn')
	},
	tableDelete: {
		label: 'tableDelete',
		icon: 'tableDelete',
		group: 'table',
		danger: true,
		command: command('deleteTable')
	}
};
