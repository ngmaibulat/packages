<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import { tick as settled, type Snippet } from 'svelte';
	import Icon from '../icon/Icon.svelte';
	import Button from '../controls/Button.svelte';
	import Checkbox from '../controls/Checkbox.svelte';
	import Textarea from '../controls/Textarea.svelte';
	import FloatingPanel from '../overlay/FloatingPanel.svelte';
	import type { RichtextLabels } from './labels.js';
	import type { DisabledTools } from './tableActions.js';
	import { changeImage, type SelectedImage } from './imageActions.js';
	import { captionOf, IMAGE_TEXT_MAX } from './resizableImage.js';

	// The tools of the selected picture, inside the line below the toolbar. Internal.

	let {
		editor,
		image,
		L,
		disabled,
		note
	}: {
		editor: Editor;
		image: SelectedImage;
		L: RichtextLabels;
		disabled: DisabledTools;
		note?: Snippet;
	} = $props();

	type Field = 'description' | 'caption';
	const attrs = $derived(image.node.attrs);
	const filled = $derived({
		description: Boolean(attrs.decorative || attrs.alt),
		caption: captionOf(image.node) !== null
	});
	const name = { description: 'imageDescription', caption: 'imageCaption' } as const;

	let buttons = $state<HTMLElement>();
	let open = $state(false);
	let panel = $state<HTMLElement>();
	let text = $state({ alt: '', decorative: false, caption: '' });

	async function show(field: Field) {
		text = {
			alt: String(attrs.alt ?? ''),
			decorative: Boolean(attrs.decorative),
			caption: captionOf(image.node) ?? ''
		};
		open = true;
		await settled();
		panel
			?.querySelector<HTMLElement>(
				field === 'caption' ? '.rt-image-caption' : 'textarea:not(:disabled), input'
			)
			?.focus();
	}
	const line = (value: string) => value.replace(/\s+/g, ' ').trim() || null;
	function save() {
		changeImage(editor, {
			alt: text.decorative ? null : line(text.alt),
			decorative: text.decorative || null,
			caption: line(text.caption)
		});
	}
	function done() {
		save();
		open = false;
	}
	/** Enter ends the panel: a new line has no place here, and a form around must not be sent. */
	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.isComposing) return;
		if (!(event.target instanceof HTMLTextAreaElement)) return;
		event.preventDefault();
		done();
	}
</script>

<span class="rt-table-name">{L.imageTools}</span>
<span class="rt-image-buttons" bind:this={buttons}>
	{#each ['description', 'caption'] as const as field (field)}
		<Button
			variant="ghost"
			size="sm"
			disabled={Boolean(attrs.uploading)}
			disabledReason={disabled.picture}
			aria-haspopup="dialog"
			aria-expanded={open}
			onclick={() => show(field)}
		>
			{#if filled[field]}<Icon name="check" size="1rem" />{/if}
			{L[name[field]]}
		</Button>
	{/each}
</span>
{#if disabled.picture}<span class="rt-line-note">{disabled.picture}</span>{/if}
{@render note?.()}

<FloatingPanel
	bind:open
	anchor={buttons}
	width="21.5rem"
	ariaLabel={L.imageTools}
	onclose={(reason) => {
		// What was typed is kept, unless the person gave it up with Escape.
		if (reason === 'outside') save();
	}}
>
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="rt-image-panel" bind:this={panel} {onkeydown}>
		<Textarea
			label={L.imageDescription}
			help={L.imageDescriptionHelp}
			rows={3}
			maxlength={IMAGE_TEXT_MAX}
			counter
			disabled={text.decorative}
			bind:value={text.alt}
		/>
		<Checkbox
			label={L.imageDecorative}
			help={L.imageDecorativeHelp}
			bind:checked={text.decorative}
		/>
		<Textarea
			label={L.imageCaption}
			help={L.imageCaptionHelp}
			rows={2}
			maxlength={IMAGE_TEXT_MAX}
			class="rt-image-caption"
			bind:value={text.caption}
		/>
		<div class="rt-image-end">
			<Button size="sm" variant="secondary" onclick={() => (open = false)}>{L.imageCancel}</Button>
			<Button size="sm" variant="primary" onclick={done}>{L.imageDone}</Button>
		</div>
	</div>
</FloatingPanel>
