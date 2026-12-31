<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import Combobox from '../controls/Combobox.svelte';
	import type { CodeLanguage, SelectedCode } from './code.js';
	import type { RichtextLabels } from './labels.js';
	import type { DisabledTools } from './tableActions.js';

	// The language of the block of code around the cursor, inside the line below the toolbar. Internal.

	let {
		editor,
		code,
		languages,
		L,
		disabled
	}: {
		editor: Editor;
		code: SelectedCode;
		languages: readonly CodeLanguage[];
		L: RichtextLabels;
		disabled: DisabledTools;
	} = $props();

	const items = $derived(languages.map(({ id, label }) => ({ id, label })));
	function choose(id: string) {
		const { tr, doc } = editor.state;
		if (!doc.nodeAt(code.pos)?.type.spec.code) return;
		editor.view.dispatch(tr.setNodeAttribute(code.pos, 'language', id || null));
		editor.view.focus();
	}
</script>

<span class="rt-table-name">{L.codeBlock}</span>
<Combobox
	class="rt-code-language"
	size="sm"
	aria-label={L.codeLanguage}
	{items}
	value={code.language ?? ''}
	selectedLabel={code.language}
	noneLabel={L.codePlain}
	placeholder={L.codePlain}
	searchLabel={L.codeSearch}
	emptyLabel={L.codeNotFound}
	disabled={Boolean(disabled.code)}
	onchange={choose}
/>
{#if disabled.code}<span class="rt-line-note">{disabled.code}</span>{/if}
