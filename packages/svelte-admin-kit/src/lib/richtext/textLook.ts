import { Extension, Mark, mergeAttributes, type Editor } from '@tiptap/core';

// Looks of letters beside bold and italic: above and below the line, and a colour from a list.

/**
 * The colours of letters, as NAMES. A stored text carries the name (`data-tc="red"`), never CSS:
 * the stylesheet decides what it looks like in the light and in the dark theme, and a sanitizer
 * lets exactly these values through. The order is that of the menu.
 */
export const TEXT_COLORS = ['gray', 'red', 'orange', 'green', 'blue', 'violet'] as const;
export type TextColorName = (typeof TEXT_COLORS)[number];

export const isTextColor = (value: unknown): value is TextColorName =>
	(TEXT_COLORS as readonly unknown[]).includes(value);

/** For the light theme, where no stylesheet reaches: a file, a mail. The same as in content.css. */
export const TEXT_COLOR_HEX: Record<TextColorName, string> = {
	gray: '#475569',
	red: '#b91c1c',
	orange: '#b45309',
	green: '#15803d',
	blue: '#1d4ed8',
	violet: '#6d28d9'
};

declare module '@tiptap/core' {
	interface Commands<ReturnType> {
		textLook: {
			toggleSuperscript: () => ReturnType;
			toggleSubscript: () => ReturnType;
			/** `null` gives the letters their usual colour back. */
			setTextColor: (color: TextColorName | null) => ReturnType;
			/** Every look of the letters goes; links and the marks of an app stay. */
			clearLook: () => ReturnType;
		};
	}
}

/** Word writes a tag, other editors a style. */
const script = (tag: 'sup' | 'sub', align: string) => () => [
	{ tag },
	{
		style: 'vertical-align',
		getAttrs: (value: string) => (value === align ? null : (false as const))
	}
];

export const Superscript = Mark.create({
	name: 'superscript',
	excludes: 'superscript subscript',
	parseHTML: script('sup', 'super'),
	renderHTML: ({ HTMLAttributes }) => ['sup', HTMLAttributes, 0]
});

export const Subscript = Mark.create({
	name: 'subscript',
	excludes: 'superscript subscript',
	parseHTML: script('sub', 'sub'),
	renderHTML: ({ HTMLAttributes }) => ['sub', HTMLAttributes, 0]
});

export const TextColor = Mark.create({
	name: 'textColor',
	addAttributes: () => ({
		color: {
			default: TEXT_COLORS[0] as TextColorName,
			parseHTML: (element: HTMLElement) => element.getAttribute('data-tc'),
			renderHTML: ({ color }: Record<string, unknown>) =>
				isTextColor(color) ? { 'data-tc': color, class: `rt-tc rt-tc-${color}` } : {}
		}
	}),
	// The colours of another program stay behind, as its fonts and sizes do.
	parseHTML: () => [
		{
			tag: 'span[data-tc]',
			getAttrs: (element) => (isTextColor(element.getAttribute('data-tc')) ? null : false)
		}
	],
	renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes), 0]
});

/** What «clear» takes away. */
export const LOOK_MARKS = [
	'bold',
	'italic',
	'strike',
	'underline',
	'code',
	'highlight',
	'superscript',
	'subscript',
	'textColor'
] as const;

export const TextLook = Extension.create({
	name: 'textLook',
	addExtensions: () => [Superscript, Subscript, TextColor],
	addCommands: () => ({
		toggleSuperscript:
			() =>
			({ commands }) =>
				commands.toggleMark('superscript'),
		toggleSubscript:
			() =>
			({ commands }) =>
				commands.toggleMark('subscript'),
		setTextColor:
			(color) =>
			({ commands }) =>
				color ? commands.setMark('textColor', { color }) : commands.unsetMark('textColor'),
		clearLook:
			() =>
			({ state, tr, dispatch }) => {
				if (!dispatch) return true;
				for (const name of LOOK_MARKS) {
					const type = state.schema.marks[name];
					if (!type) continue;
					for (const { $from, $to } of tr.selection.ranges)
						if ($from.pos < $to.pos) tr.removeMark($from.pos, $to.pos, type);
					tr.removeStoredMark(type);
				}
				return true;
			}
	}),
	addKeyboardShortcuts() {
		const run = (name: 'toggleSuperscript' | 'toggleSubscript' | 'clearLook') => () =>
			(this.editor as Editor).commands[name]();
		return {
			'Mod-.': run('toggleSuperscript'),
			'Mod-,': run('toggleSubscript'),
			'Mod-\\': run('clearLook')
		};
	}
});
