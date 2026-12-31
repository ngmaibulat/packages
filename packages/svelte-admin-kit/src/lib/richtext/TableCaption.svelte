<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import type { TableRect } from '@tiptap/pm/tables';
	import { tick as settled } from 'svelte';
	import Icon from '../icon/Icon.svelte';
	import Button from '../controls/Button.svelte';
	import Textarea from '../controls/Textarea.svelte';
	import FloatingPanel from '../overlay/FloatingPanel.svelte';
	import type { RichtextLabels } from './labels.js';
	import { TABLE_CAPTION_MAX, tableCaptionOf } from './tables.js';

	// The words above a table, written in a small panel like those of a picture. Internal.

	let {
		editor,
		rect,
		L,
		reason
	}: { editor: Editor; rect: TableRect; L: RichtextLabels; reason?: string } = $props();

	const caption = $derived(tableCaptionOf(rect.table));
	let anchor = $state<HTMLElement>();
	let panel = $state<HTMLElement>();
	let open = $state(false);
	let text = $state('');

	async function show() {
		text = caption ?? '';
		open = true;
		await settled();
		panel?.querySelector('textarea')?.focus();
	}
	function save() {
		const value = text.replace(/\s+/g, ' ').trim() || null;
		const pos = rect.tableStart - 1;
		const table = editor.state.doc.nodeAt(pos);
		if (table?.type.name === 'table' && table.attrs.caption !== value)
			editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'caption', value));
	}
	function done() {
		save();
		open = false;
		editor.view.focus();
	}
	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.isComposing) return;
		if (!(event.target instanceof HTMLTextAreaElement)) return;
		event.preventDefault();
		done();
	}
</script>

<span class="rt-image-buttons" bind:this={anchor}>
	<Button
		variant="ghost"
		size="sm"
		disabledReason={reason}
		aria-haspopup="dialog"
		aria-expanded={open}
		onclick={show}
	>
		{#if caption}<Icon name="check" size="1rem" />{/if}
		{L.tableCaption}
	</Button>
</span>
<FloatingPanel
	bind:open
	{anchor}
	width="21.5rem"
	ariaLabel={L.tableCaption}
	onclose={(why) => {
		// What was typed is kept, unless the person gave it up with Escape.
		if (why === 'outside') save();
	}}
>
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="rt-image-panel" bind:this={panel} {onkeydown}>
		<Textarea
			label={L.tableCaption}
			help={L.tableCaptionHelp}
			rows={2}
			maxlength={TABLE_CAPTION_MAX}
			bind:value={text}
		/>
		<div class="rt-image-end">
			<Button size="sm" variant="secondary" onclick={() => (open = false)}>{L.imageCancel}</Button>
			<Button size="sm" variant="primary" onclick={done}>{L.imageDone}</Button>
		</div>
	</div>
</FloatingPanel>
