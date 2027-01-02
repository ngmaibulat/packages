<script lang="ts">
	import type { CodeHighlighter, CodeLanguage } from './code.js';
	import { onDestroy, onMount, type Snippet } from 'svelte';
	import { Editor, type AnyExtension } from '@tiptap/core';
	import { Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model';
	import type { EditorView } from '@tiptap/pm/view';
	import {
		buildRichtextExtensions,
		DEFAULT_MENTION_KINDS,
		HIGHLIGHT_COLORS,
		type HighlightColor,
		type MentionKindStyle
	} from './extensions.js';
	import {
		buildEmojiSuggestion,
		buildEntitySuggestion,
		buildMentionSuggestion,
		buildSlashExtension,
		type AppSlashItem,
		type MentionCandidate
	} from './suggestions.js';
	import { resolveRichtextLabels, type RichtextLabels } from './labels.js';
	import { insertDetails, insertLink } from './editorActions.js';
	import { richtextIcons, type RichtextIconName } from './icons.js';
	import Icon from '../icon/Icon.svelte';
	import Button from '../controls/Button.svelte';
	import Menu from '../overlay/Menu.svelte';
	import { layoutOf } from './columns.js';
	import { isProperties } from './properties.js';
	import { pastedTables, tableAt } from './tables.js';
	import { currentAlign, withoutDefaults, type TextAlign } from './textAlign.js';
	import { isTextColor, TEXT_COLORS, type TextColorName } from './textLook.js';
	import type { DisabledTools } from './tableActions.js';
	import TableSize from './TableSize.svelte';
	import TableTools from './TableTools.svelte';
	import './richtext.css';

	let {
		value,
		dark = false,
		onChange,
		mentionCandidates,
		mentionKinds,
		searchEntities,
		entityTrigger = '[[',
		placeholder,
		uploadImage,
		labels,
		extensions = [],
		collaboration = false,
		editable = true,
		ariaLabel,
		onContentError,
		disabledTools = {},
		tableNote,
		propertyNames = [],
		propertiesNote,
		slashItems = [],
		codeLanguages = [],
		codeHighlighter,
		columns = false,
		tableCaptions = false
	}: {
		/**
		 * Stringified tiptap JSON ('' ⇒ empty document). Ignored when
		 * `collaboration` is on: the document then lives in the shared state the
		 * Collaboration extension is bound to.
		 */
		value?: string;
		dark?: boolean;
		onChange: (json: string) => void;
		mentionCandidates?: { id: string; name: string; kind?: string }[];
		/**
		 * Render styles per mention kind (merged over DEFAULT_MENTION_KINDS). Pass
		 * the same map to the server-side `buildRichtextExtensions`.
		 */
		mentionKinds?: Record<string, MentionKindStyle>;
		/**
		 * Async search behind a second trigger (`entityTrigger`, default '[[') that
		 * inserts a mention of a non-person kind. Absent ⇒ no second trigger.
		 */
		searchEntities?: (query: string) => Promise<MentionCandidate[]>;
		entityTrigger?: string;
		placeholder?: string;
		/** Absent ⇒ image paste/drop/picker is disabled (S3 not configured). */
		uploadImage?: (file: File) => Promise<{ id: string; url: string }>;
		labels?: Partial<RichtextLabels>;
		/**
		 * Extra tiptap extensions, added after the kit's own (e.g. Collaboration
		 * and CollaborationCaret). Read once, when the editor is created.
		 */
		extensions?: AnyExtension[];
		/**
		 * The document is a shared one (Yjs, through an extension in
		 * `extensions`): the editor sets no content of its own, never replaces it
		 * from `value`, and leaves StarterKit's undo out — the Collaboration
		 * extension's undo takes its place, so the toolbar buttons still work.
		 * Read once, when the editor is created.
		 */
		collaboration?: boolean;
		/** `false` shows the document read-only, without the toolbar. */
		editable?: boolean;
		/** Accessible name of the text box. Defaults to `labels.editor`. */
		ariaLabel?: string;
		/**
		 * `value` holds something this editor has no extension for. It shows an
		 * error and stays read-only, because an edit would save an empty document
		 * over the content it could not load.
		 */
		onContentError?: (error: Error) => void;
		/**
		 * Tools that are off for the moment, each with the reason. The app decides: a
		 * reviewer who may only suggest cannot change the structure of a table.
		 */
		disabledTools?: DisabledTools;
		/** Stands at the end of the table's tools, e.g. a button that switches them on. */
		tableNote?: Snippet;
		/** Names that "Add property" proposes, e.g. the ones that similar documents use. */
		propertyNames?: readonly string[];
		/** Stands in the line of the properties, e.g. what they are used for. */
		propertiesNote?: Snippet;
		/** Lines that the app adds at the end of the "/" menu. */
		slashItems?: readonly AppSlashItem[];
		/** The languages that a block of code can have, in the order of the list. Read as it changes. */
		codeLanguages?: readonly CodeLanguage[];
		/** Colours the code while it is edited. Read once, when the editor is created. */
		codeHighlighter?: CodeHighlighter;
		/** The "/" menu offers columns: text beside text. */
		columns?: boolean;
		/** A table can be given a caption. */
		tableCaptions?: boolean;
	} = $props();

	const L = $derived(resolveRichtextLabels(labels));

	let container: HTMLDivElement;
	let box: HTMLDivElement | undefined = $state();
	let sizeOpen = $state(false);
	function insertTable(rows: number, cols: number) {
		sizeOpen = false;
		editor?.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
	}
	let fileInput: HTMLInputElement | undefined = $state();
	// The highlight palette row under the toolbar; open while choosing a colour.
	let highlightOpen = $state(false);
	const HIGHLIGHT_LABEL_KEY: Record<HighlightColor, keyof RichtextLabels> = {
		yellow: 'highlightYellow',
		green: 'highlightGreen',
		blue: 'highlightBlue',
		pink: 'highlightPink',
		orange: 'highlightOrange'
	};
	function applyHighlight(color: HighlightColor | null) {
		const chain = editor?.chain().focus();
		if (!chain) return;
		if (color) chain.setHighlight({ color }).run();
		else chain.unsetHighlight().run();
		highlightOpen = false;
	}
	let editor: Editor | undefined = $state();
	// Bumped after transactions, at most once per microtask (see queueTick), so
	// toolbar active-states re-derive.
	let tick = $state(0);
	// Never bump it inside the transaction itself. When the parent removes this
	// component while the editor has the focus, Svelte takes the DOM out before
	// it runs onDestroy; the browser fires `blur` at that moment, tiptap answers
	// with a transaction, and a state write there throws state_unsafe_mutation.
	// By the time the microtask runs, onDestroy has cleared `editor`.
	let tickQueued = false;
	function queueTick(): void {
		if (tickQueued) return;
		tickQueued = true;
		queueMicrotask(() => {
			tickQueued = false;
			if (editor) tick += 1;
		});
	}
	// What went wrong with the last picture or link, under the text.
	let notice = $state<string | null>(null);
	let contentError = $state(false);
	const canEdit = $derived(editable && !contentError);
	// Deliberately the initial value only — this is the echo guard the value
	// $effect below compares against, not a reactive mirror.
	// svelte-ignore state_referenced_locally
	let lastEmitted = value ?? '';

	function parseContent(json: string): object {
		if (!json) return EMPTY;
		try {
			const parsed = JSON.parse(json);
			if (parsed && typeof parsed === 'object' && parsed.type === 'doc') return parsed;
		} catch {
			// Not JSON (caller handed us markdown or plain text by mistake):
			// show it as literal text rather than losing it.
		}
		return {
			type: 'doc',
			content: json.split('\n').map((line) => ({
				type: 'paragraph',
				content: line ? [{ type: 'text', text: line }] : []
			}))
		};
	}

	const EMPTY = { type: 'doc', content: [{ type: 'paragraph' }] };

	/**
	 * `value` as content for the editor. tiptap answers an unknown node or mark
	 * with an empty document and only a console warning, so look for one first.
	 */
	function loadable(schema: Schema, json: string): object {
		const content = parseContent(json);
		try {
			ProseMirrorNode.fromJSON(schema, content);
			contentError = false;
			return content;
		} catch (error) {
			contentError = true;
			onContentError?.(error instanceof Error ? error : new Error(String(error)));
			return EMPTY;
		}
	}

	// --- image upload flow -------------------------------------------------

	// Uploads that have ended, by their temporary URL: the real one, or null if
	// the upload failed. Nothing on screen depends on it.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const settledUploads = new Map<string, string | null>();

	/**
	 * Replace the temporary URLs of uploads that have ended. Returns whether
	 * there were any.
	 *
	 * Not undoable, and attribute by attribute, so that undoing something else
	 * does not bring a revoked URL back. Undo and redo can still do that, by
	 * restoring an image that was not in the document when its upload ended;
	 * that is why this also runs after every change.
	 */
	function settleImages(target: Editor): boolean {
		if (settledUploads.size === 0) return false;
		const { state, view } = target;
		const tr = state.tr.setMeta('addToHistory', false);
		state.doc.descendants((node, pos) => {
			if (node.type.name !== 'image') return;
			const url = settledUploads.get(node.attrs.src as string);
			if (url === undefined) return;
			const at = tr.mapping.map(pos);
			if (url === null) tr.delete(at, at + node.nodeSize);
			else tr.setNodeAttribute(at, 'src', url).setNodeAttribute(at, 'uploading', false);
		});
		if (!tr.docChanged) return false;
		view.dispatch(tr);
		return true;
	}

	function settleUpload(tempUrl: string, url: string | null): void {
		settledUploads.set(tempUrl, url);
		if (editor) settleImages(editor);
	}

	function startImageUpload(file: File): void {
		if (!editor || !uploadImage) return;
		notice = null;
		const tempUrl = URL.createObjectURL(file);
		editor
			.chain()
			.focus()
			.insertContent({ type: 'image', attrs: { src: tempUrl, uploading: true } })
			.run();
		uploadImage(file)
			.then(({ url }) => settleUpload(tempUrl, url))
			.catch(() => {
				settleUpload(tempUrl, null);
				notice = L.imageUploadFailed;
			})
			.finally(() => URL.revokeObjectURL(tempUrl));
	}

	function takeImageFiles(list: FileList | undefined | null): File[] {
		return Array.from(list ?? []).filter((f) => f.type.startsWith('image/'));
	}

	function handlePaste(_view: EditorView, event: ClipboardEvent): boolean {
		const images = takeImageFiles(event.clipboardData?.files);
		if (images.length === 0) return false;
		// Excel copies its cells as a picture too.
		if (/<table/i.test(event.clipboardData?.getData('text/html') ?? '')) return false;
		if (!uploadImage) {
			notice = L.imageUploadDisabled;
			return true; // swallow: never paste a data-URL/file into the doc
		}
		event.preventDefault();
		images.forEach(startImageUpload);
		return true;
	}

	function handleDrop(
		_view: EditorView,
		event: DragEvent,
		_slice: unknown,
		moved: boolean
	): boolean {
		if (moved) return false;
		const images = takeImageFiles(event.dataTransfer?.files);
		if (images.length === 0) return false;
		if (!uploadImage) {
			notice = L.imageUploadDisabled;
			return true;
		}
		event.preventDefault();
		images.forEach(startImageUpload);
		return true;
	}

	function onFilePicked(event: Event): void {
		const input = event.currentTarget as HTMLInputElement;
		takeImageFiles(input.files).forEach(startImageUpload);
		input.value = '';
	}

	// --- editor lifecycle --------------------------------------------------

	onMount(() => {
		editor = new Editor({
			element: container,
			extensions: [
				...buildRichtextExtensions({
					placeholder: placeholder ?? L.slashHint,
					mentionSuggestion: buildMentionSuggestion(() => mentionCandidates ?? [], L),
					extraMentionSuggestions: searchEntities
						? [
								buildEntitySuggestion((q) => searchEntities(q), L, {
									char: entityTrigger,
									adornmentFor: (c) =>
										({ ...DEFAULT_MENTION_KINDS, ...(mentionKinds ?? {}) })[c.kind ?? '']?.prefix ??
										entityTrigger
								})
							]
						: [],
					mentionKinds,
					emojiSuggestion: buildEmojiSuggestion(L),
					detailsLabels: { expand: L.detailsExpand, collapse: L.detailsCollapse },
					undoRedo: !collaboration,
					textAlignAllowed: () => !disabledTools.textAlign,
					codeHighlighter
				}),
				buildSlashExtension(
					L,
					{
						addLink,
						addTable: () => (sizeOpen = true),
						pickImage: () => {
							if (uploadImage) fileInput?.click();
							else notice = L.imageUploadDisabled;
						}
					},
					() => slashItems,
					() => columns && !disabledTools.columns
				),
				...extensions
			],
			editable,
			editorProps: {
				handlePaste,
				handleDrop,
				transformPastedHTML: pastedTables,
				attributes: () => ({ 'aria-label': ariaLabel ?? L.editor })
			},
			onUpdate: ({ editor: current }) => {
				if (contentError) return;
				// Changes the document again, which reports the result.
				if (settleImages(current)) return;
				lastEmitted = JSON.stringify(withoutDefaults(current.getJSON()));
				onChange(lastEmitted);
			},
			onTransaction: queueTick
		});
		// Loaded here rather than through the `content` option, because checking
		// it needs the schema.
		// Not undoable: there was nothing before it.
		if (!collaboration) show(editor, value ?? '', false);
	});

	/** Replace the document without reporting it: the parent already has it. */
	function show(target: Editor, json: string, undoable: boolean): void {
		const content = loadable(target.schema, json);
		target
			.chain()
			.setMeta('addToHistory', undoable)
			.setContent(content, { emitUpdate: false })
			.run();
	}

	onDestroy(() => {
		editor?.destroy();
		editor = undefined;
	});

	// External value updates (draft restored, form reset) — guarded against the
	// editor's own onUpdate echo, same feedback-loop pattern as MarkdownEditor.
	$effect(() => {
		if (collaboration) return;
		const next = value ?? '';
		if (editor && next !== lastEmitted) {
			lastEmitted = next;
			show(editor, next, true);
		}
	});

	$effect(() => {
		// `false`: tiptap would otherwise report an update that is not one.
		if (editor && editor.isEditable !== canEdit) editor.setEditable(canEdit, false);
	});

	export function focus(): void {
		editor?.commands.focus();
	}

	function addLink(): void {
		const typed = window.prompt(L.linkPrompt);
		if (!editor || !typed?.trim()) return;
		notice = insertLink(editor, typed) ? null : L.linkInvalid;
	}

	// --- toolbar -----------------------------------------------------------

	/* The hue an action's icon carries at all times. Assigned per ACTION, not per
	   group: `codeBlock` sits in the blocks group but is code-coloured, because
	   the point of the colour is to name the thing the button makes, not where it
	   happens to sit in the row. richtext.css turns each one into a `color` rule;
	   the pressed state then tints itself from `currentColor`, so a tone needs no
	   second entry anywhere. */
	type ToolbarTone = 'mark' | 'list' | 'code' | 'block' | 'insert' | 'history';

	type ToolbarButton = {
		key: string;
		title: string;
		/** The key that does the same with Ctrl; said in the tip. */
		keys?: string;
		icon: RichtextIconName;
		tone: ToolbarTone;
		/** Said instead of the title's own words, with them: why it is off. */
		reason?: string;
		isActive?: () => boolean;
		isDisabled?: () => boolean;
		run: () => void;
	};

	const COLOR_LABELS: Record<TextColorName, keyof RichtextLabels> = {
		gray: 'textColorGray',
		red: 'textColorRed',
		orange: 'textColorOrange',
		green: 'textColorGreen',
		blue: 'textColorBlue',
		violet: 'textColorViolet'
	};
	const color = $derived.by(() => {
		void tick;
		return TEXT_COLORS.find((name) => editor?.isActive('textColor', { color: name })) ?? null;
	});
	const colorItems = $derived([
		...TEXT_COLORS.map((name) => ({
			key: name as string,
			label: L[COLOR_LABELS[name]],
			labelClass: `rt-tc-${name}`,
			checked: name === color
		})),
		{ key: '', label: L.textColorUsual, checked: color === null, separator: true }
	]);
	const setColor = (key: string) =>
		editor
			?.chain()
			.focus()
			.setTextColor(isTextColor(key) ? key : null)
			.run();
	const withKey = (title: string, key: string) => `${title}, ${mac ? '⌘' : 'Ctrl+'}${key}`;

	const LEVELS = [1, 2, 3, 4, 5, 6] as const;
	type Kind = 'text' | `h${(typeof LEVELS)[number]}`;
	const kindLabel = (kind: Kind) =>
		kind === 'text' ? L.blockText : L[`heading${kind[1]}` as 'heading1'];
	/** The kind that all selected blocks have; null for several kinds, or for none of these. */
	const kind = $derived.by((): Kind | null => {
		void tick;
		if (!editor) return null;
		const level = LEVELS.find((l) => editor!.isActive('heading', { level: l }));
		return level ? `h${level}` : editor.isActive('paragraph') ? 'text' : null;
	});
	const kindItems = $derived(
		(['text', ...LEVELS.map((l) => `h${l}` as const)] as Kind[]).map((key, i) => ({
			key,
			label: kindLabel(key),
			labelClass: `rt-kind rt-kind-${key}`,
			shortcut: `${mac ? '⌘⌥' : 'Ctrl+Alt+'}${i}`,
			checked: key === kind
		}))
	);
	const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
	function setKind(key: string) {
		const chain = editor?.chain().focus();
		if (key === 'text') chain?.setParagraph().run();
		else chain?.setHeading({ level: Number(key[1]) as 1 }).run();
	}

	const toolbarGroups = $derived.by((): ToolbarButton[][] => {
		void tick; // re-derive active states after transactions (see queueTick)
		const e = editor;
		if (!e) return [];
		const chain = () => e.chain().focus();
		// Undefined: nothing here can be aligned (a code block, a picture).
		const align = e.can().setTextAlign('left') ? currentAlign(e.state) : undefined;
		return [
			[
				{
					key: 'bold',
					title: L.bold,
					icon: 'bold',
					tone: 'mark',
					isActive: () => e.isActive('bold'),
					run: () => chain().toggleBold().run()
				},
				{
					key: 'italic',
					title: L.italic,
					icon: 'italic',
					tone: 'mark',
					isActive: () => e.isActive('italic'),
					run: () => chain().toggleItalic().run()
				},
				{
					key: 'strike',
					title: L.strike,
					icon: 'strike',
					tone: 'mark',
					isActive: () => e.isActive('strike'),
					run: () => chain().toggleStrike().run()
				},
				{
					key: 'highlight',
					title: L.highlight,
					icon: 'highlight',
					tone: 'mark',
					isActive: () => highlightOpen || e.isActive('highlight'),
					run: () => (highlightOpen = !highlightOpen)
				},
				{
					key: 'superscript',
					title: L.superscript,
					keys: '.',
					icon: 'superscript',
					tone: 'mark',
					isActive: () => e.isActive('superscript'),
					run: () => chain().toggleSuperscript().run()
				},
				{
					key: 'subscript',
					title: L.subscript,
					keys: ',',
					icon: 'subscript',
					tone: 'mark',
					isActive: () => e.isActive('subscript'),
					run: () => chain().toggleSubscript().run()
				},
				{
					key: 'code',
					title: L.inlineCode,
					icon: 'inlineCode',
					tone: 'code',
					isActive: () => e.isActive('code'),
					run: () => chain().toggleCode().run()
				},
				{
					key: 'clearLook',
					title: L.clearLook,
					keys: '\\',
					icon: 'clearLook',
					tone: 'history',
					run: () => chain().clearLook().run()
				}
			],
			[
				{
					key: 'bulletList',
					title: L.bulletList,
					icon: 'bulletList',
					tone: 'list',
					isActive: () => e.isActive('bulletList'),
					run: () => chain().toggleBulletList().run()
				},
				{
					key: 'orderedList',
					title: L.orderedList,
					icon: 'orderedList',
					tone: 'list',
					isActive: () => e.isActive('orderedList'),
					run: () => chain().toggleOrderedList().run()
				},
				{
					key: 'taskList',
					title: L.taskList,
					icon: 'taskList',
					tone: 'list',
					isActive: () => e.isActive('taskList'),
					run: () => chain().toggleTaskList().run()
				}
			],
			(
				[
					['left', 'alignLeft'],
					['center', 'alignCenter'],
					['right', 'alignRight']
				] as [TextAlign, 'alignLeft' | 'alignCenter' | 'alignRight'][]
			).map(([value, name]) => ({
				key: name,
				title: L[name],
				icon: name,
				tone: 'block' as const,
				reason: disabledTools.textAlign,
				isActive: () => align === value,
				isDisabled: () => align === undefined || Boolean(disabledTools.textAlign),
				run: () => chain().setTextAlign(value).run()
			})),
			[
				{
					key: 'blockquote',
					title: L.blockquote,
					icon: 'blockquote',
					tone: 'block',
					isActive: () => e.isActive('blockquote'),
					run: () => chain().toggleBlockquote().run()
				},
				{
					key: 'codeBlock',
					title: L.codeBlock,
					icon: 'codeBlock',
					tone: 'code',
					isActive: () => e.isActive('codeBlock'),
					run: () => chain().toggleCodeBlock().run()
				},
				{
					key: 'table',
					title: L.table,
					icon: 'table',
					tone: 'block',
					// Columns and properties are stored as a table and are none.
					isActive: () => {
						const at = tableAt(e.state);
						return at !== null && !layoutOf(at.table) && !isProperties(at.table);
					},
					run: () => (sizeOpen = !sizeOpen)
				}
			],
			[
				{
					key: 'link',
					title: L.link,
					icon: 'link',
					tone: 'insert',
					isActive: () => e.isActive('link'),
					run: () => {
						if (e.isActive('link')) chain().unsetLink().run();
						else addLink();
					}
				},
				{
					key: 'image',
					title: L.image,
					icon: 'image',
					tone: 'insert',
					isDisabled: () => !uploadImage,
					run: () => fileInput?.click()
				},
				{
					key: 'callout',
					title: L.callout,
					icon: 'callout',
					tone: 'block',
					isActive: () => e.isActive('callout'),
					run: () =>
						e.isActive('callout')
							? chain().unsetCallout().run()
							: chain().setCallout({ kind: 'info' }).run()
				},
				{
					key: 'details',
					title: L.details,
					icon: 'details',
					tone: 'block',
					isActive: () => e.isActive('details'),
					run: () => (e.isActive('details') ? chain().unsetDetails().run() : insertDetails(e))
				},
				{
					key: 'hr',
					title: L.horizontalRule,
					icon: 'horizontalRule',
					tone: 'block',
					run: () => chain().setHorizontalRule().run()
				}
			],
			[
				{
					key: 'undo',
					title: L.undo,
					icon: 'undo',
					tone: 'history',
					isDisabled: () => !e.can().undo(),
					run: () => chain().undo().run()
				},
				{
					key: 'redo',
					title: L.redo,
					icon: 'redo',
					tone: 'history',
					isDisabled: () => !e.can().redo(),
					run: () => chain().redo().run()
				}
			]
		];
	});
</script>

<div class={['rt-editor', dark && 'rt-dark', !canEdit && 'rt-readonly']} bind:this={box}>
	{#if canEdit}
		<div class="rt-toolbar" role="toolbar" aria-label={L.toolbar}>
			<Menu
				size="sm"
				variant="ghost"
				class="rt-kind-button"
				label={kind ? `${L.blockKind}: ${kindLabel(kind)}` : L.blockKind}
				items={kindItems}
				onselect={setKind}
			>
				{#snippet trigger()}
					<span class="rt-kind-now">{kind ? kindLabel(kind) : L.blockKind}</span>
					<Icon name="chevronDown" size="1rem" />
				{/snippet}
			</Menu>
			{#each toolbarGroups as group, gi (gi)}
				<span class="rt-tb-sep"></span>
				{#each group as button (button.key)}
					{@const active = button.isActive?.() ?? false}
					<Button
						variant="ghost"
						size="sm"
						shape="square"
						class="rt-tb-tone-{button.tone}{active ? ' rt-tb-active' : ''}"
						disabled={button.isDisabled?.() ?? false}
						title={button.reason
							? `${button.title}: ${button.reason}`
							: button.keys
								? withKey(button.title, button.keys)
								: button.title}
						ariaLabel={button.title}
						ariaPressed={button.isActive ? active : undefined}
						onclick={button.run}
					>
						<Icon name={button.icon} registry={richtextIcons} />
					</Button>
					{#if button.key === 'highlight'}
						<Menu
							size="sm"
							variant="ghost"
							class="rt-color-button"
							label={color ? `${L.textColor}: ${L[COLOR_LABELS[color]]}` : L.textColor}
							items={colorItems}
							onselect={setColor}
						>
							{#snippet trigger()}<span class={['rt-color-sign', color && `rt-tc-${color}`]}>
									<Icon name="textColor" registry={richtextIcons} />
								</span>{/snippet}
						</Menu>
					{/if}
				{/each}
			{/each}
			{#if sizeOpen}
				<TableSize
					{L}
					oninsert={insertTable}
					onclose={(refocus) => {
						sizeOpen = false;
						if (refocus) editor?.commands.focus();
					}}
				/>
			{/if}
		</div>
		{#if highlightOpen}
			<div class="rt-hl-palette" role="group" aria-label={L.highlight}>
				{#each HIGHLIGHT_COLORS as color (color)}
					<button
						type="button"
						class="rt-hl-swatch rt-hl rt-hl-{color}"
						title={L[HIGHLIGHT_LABEL_KEY[color]]}
						aria-label={L[HIGHLIGHT_LABEL_KEY[color]]}
						aria-pressed={editor?.isActive('highlight', { color }) ?? false}
						onclick={() => applyHighlight(color)}
					></button>
				{/each}
				<button type="button" class="rt-hl-remove" onclick={() => applyHighlight(null)}>
					{L.highlightRemove}
				</button>
			</div>
		{/if}
		{#if editor && box}
			<TableTools
				{editor}
				{box}
				{tick}
				{L}
				disabled={disabledTools}
				note={tableNote}
				{propertyNames}
				{propertiesNote}
				upload={uploadImage}
				languages={codeLanguages}
				captions={tableCaptions}
			/>
		{/if}
	{/if}
	<div
		class="rt-content"
		style:--rt-summary-placeholder={JSON.stringify(L.detailsSummaryPlaceholder)}
		bind:this={container}
	></div>
	{#if contentError}
		<div class="rt-upload-error" role="alert">{L.contentError}</div>
	{/if}
	{#if notice}
		<div class="rt-upload-error" role="alert">{notice}</div>
	{/if}
	<input
		type="file"
		accept="image/png,image/jpeg,image/gif,image/webp"
		multiple
		class="rt-hidden-input"
		bind:this={fileInput}
		onchange={onFilePicked}
	/>
</div>
