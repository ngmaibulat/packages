<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import {
		ensureMonacoConfigured,
		monaco,
		setEntitySearch,
		setMentionCandidates,
		type MentionCandidate
	} from './monacoSetup';

	let {
		value,
		dark = false,
		onChange,
		mentionCandidates,
		searchEntities,
		entityLabel
	}: {
		value: string;
		dark?: boolean;
		onChange: (v: string) => void;
		mentionCandidates?: { id: string; name: string; kind?: string }[];
		/** Async record search behind '[['; absent ⇒ no '[[' suggestions. */
		searchEntities?: (query: string) => Promise<MentionCandidate[]>;
		/** Short label shown beside each '[[' hit, e.g. its kind prefix. */
		entityLabel?: (candidate: MentionCandidate) => string;
	} = $props();

	let container: HTMLDivElement;
	let editor: monaco.editor.IStandaloneCodeEditor | undefined;

	// Smart list continuation on Enter — monaco-editor's bundled 'markdown'
	// language is just a tokenizer/grammar (unlike full VSCode, which gets this
	// from its markdown-language-features extension), so there's no built-in
	// support for it; both regexes share the same group layout (1=indent,
	// ...,5=text after the marker) so the emptiness/indent checks below can stay
	// generic across bullet vs. ordered lists.
	const BULLET_RE = /^(\s*)([-*+])(\s+)(\[[ xX]\]\s+)?(.*)$/;
	const ORDERED_RE = /^(\s*)(\d+)([.)])(\s+)(.*)$/;

	function plainEnter(ed: monaco.editor.ICodeEditor) {
		ed.trigger('keyboard', 'type', { text: '\n' });
	}

	function continueList(ed: monaco.editor.ICodeEditor) {
		const model = ed.getModel();
		const selections = ed.getSelections() ?? [];
		// Several cursors: Monaco knows how to do that, one list at a time does not.
		if (!model || selections.length !== 1) return plainEnter(ed);

		const selection = selections[0];
		const { lineNumber, column } = selection.getStartPosition();
		const lineContent = model.getLineContent(lineNumber);
		const bulletMatch = lineContent.match(BULLET_RE);
		const match = bulletMatch ?? lineContent.match(ORDERED_RE);
		if (!match) return plainEnter(ed);

		// In front of the text, there is no item to continue yet.
		const textStart = lineContent.length - match[5].length + 1;
		if (column < textStart) return plainEnter(ed);

		ed.pushUndoStop();

		if (match[5].trim() === '' && selection.isEmpty()) {
			// Enter on an empty list item exits the list instead of piling on
			// another empty bullet, mirroring GitHub/typical editor behavior.
			const indent = match[1];
			ed.executeEdits('markdown-list', [
				{
					range: new monaco.Range(lineNumber, 1, lineNumber, lineContent.length + 1),
					text: indent
				}
			]);
			ed.setPosition({ lineNumber, column: indent.length + 1 });
			ed.pushUndoStop();
			return;
		}

		// A fresh, unchecked checkbox on continuation (not carrying over the
		// previous item's checked state) — same as GitHub's task-list editing.
		const prefix = bulletMatch
			? match[1] + match[2] + ' ' + (match[4] ? '[ ] ' : '')
			: `${match[1]}${Number(match[2]) + 1}${match[3]} `;

		// The whole selection, so that Enter replaces what is selected.
		ed.executeEdits('markdown-list', [{ range: selection, text: `\n${prefix}` }]);
		const position = { lineNumber: lineNumber + 1, column: prefix.length + 1 };
		ed.setPosition(position);
		ed.revealPosition(position);
		ed.pushUndoStop();
	}

	// Exposed for bind:this callers — inserts `text` on its own line(s) at
	// the current cursor position and leaves the cursor on the line right
	// after it. A deterministic executeEdits() call, the same technique
	// continueList above already uses.
	export function insertAtCursor(text: string) {
		if (!editor) return;
		const model = editor.getModel();
		const position = editor.getPosition();
		if (!model || !position) return;

		const currentLine = model.getLineContent(position.lineNumber);
		const needsLeadingNewline = currentLine.trim().length > 0;
		const insertText = `${needsLeadingNewline ? '\n' : ''}${text}\n`;

		editor.executeEdits('insert-snippet', [
			{
				range: new monaco.Range(
					position.lineNumber,
					position.column,
					position.lineNumber,
					position.column
				),
				text: insertText
			}
		]);

		const newlineCount = (insertText.match(/\n/g) ?? []).length;
		editor.setPosition({ lineNumber: position.lineNumber + newlineCount, column: 1 });
		editor.focus();
	}

	onMount(() => {
		ensureMonacoConfigured();
		editor = monaco.editor.create(container, {
			value,
			language: 'markdown',
			theme: dark ? 'vs-dark' : 'vs',
			minimap: { enabled: false },
			fontSize: 13,
			wordWrap: 'on',
			automaticLayout: true,
			lineNumbersMinChars: 3,
			// Monaco's default reserves scrollable empty space below the last line
			// (so the last line can be scrolled up to the top, as in a full source
			// file) — that reads as unwanted bottom padding in a short comment/
			// description box, so it's turned off here.
			scrollBeyondLastLine: false
		});
		editor.onDidChangeModelContent(() => onChange(editor?.getValue() ?? ''));
		// A keybinding rather than a keydown handler, which runs before Monaco's own
		// bindings: Enter then added a bullet instead of accepting the @mention
		// highlighted in the suggestion list.
		editor.addAction({
			id: 'sak.continue-list',
			label: 'Continue list',
			keybindings: [monaco.KeyCode.Enter],
			keybindingContext:
				'editorTextFocus && !editorReadonly && !suggestWidgetVisible || editorTextFocus && !editorReadonly && !suggestWidgetHasFocusedSuggestion',
			run: continueList
		});
	});

	onDestroy(() => {
		editor?.dispose();
	});

	$effect(() => {
		const model = editor?.getModel();
		if (model && model.getValue() !== value) model.setValue(value);
	});

	$effect(() => {
		monaco.editor.setTheme(dark ? 'vs-dark' : 'vs');
	});

	$effect(() => {
		setMentionCandidates(mentionCandidates ?? []);
	});

	$effect(() => {
		setEntitySearch(searchEntities ?? null, entityLabel);
	});
</script>

<div bind:this={container} style="height: 100%"></div>
