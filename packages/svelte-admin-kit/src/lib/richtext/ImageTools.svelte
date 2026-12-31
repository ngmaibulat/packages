<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import { tick as settled } from 'svelte';
	import Icon from '../icon/Icon.svelte';
	import Button from '../controls/Button.svelte';
	import Checkbox from '../controls/Checkbox.svelte';
	import Textarea from '../controls/Textarea.svelte';
	import FloatingPanel from '../overlay/FloatingPanel.svelte';
	import type { RichtextLabels } from './labels.js';
	import type { DisabledTools } from './tableActions.js';
	import { changeImage, followImage, type SelectedImage } from './imageActions.js';
	import {
		captionOf,
		IMAGE_PLACES,
		IMAGE_TEXT_MAX,
		placeOf,
		storedPlace
	} from './resizableImage.js';
	import { CROP_TYPES } from './crop.js';
	import { richtextIcons } from './icons.js';
	import ImageCrop from './ImageCrop.svelte';

	// The tools of the selected picture, inside the line below the toolbar. Internal.

	let {
		editor,
		image,
		L,
		disabled,
		upload
	}: {
		editor: Editor;
		image: SelectedImage;
		L: RichtextLabels;
		disabled: DisabledTools;
		upload?: (file: File) => Promise<{ url: string }>;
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
	// --- place, crop, another file --------------------------------------------------

	const PLACES = {
		left: 'imageLeft',
		center: 'imageCenter',
		right: 'imageRight',
		'beside-left': 'imageBesideLeft',
		'beside-right': 'imageBesideRight'
	} as const;

	const src = $derived(String(attrs.src ?? ''));
	/** The bytes of the selected picture, when it is ours and a browser can write it again. */
	let source = $state.raw<{ src: string; blob: Blob | null } | null>(null);
	$effect(() => {
		const wanted = src;
		if (!upload || attrs.uploading || source?.src === wanted) return;
		const ours = URL.canParse(wanted, location.href)
			? new URL(wanted, location.href).origin === location.origin
			: false;
		const stop = new AbortController();
		void (async () => {
			let blob: Blob | null = null;
			if (ours) {
				const answer = await fetch(wanted, { signal: stop.signal }).catch(() => null);
				const got = answer?.ok ? await answer.blob().catch(() => null) : null;
				if (got && CROP_TYPES.includes(got.type)) blob = got;
			}
			if (!stop.signal.aborted) source = { src: wanted, blob };
		})();
		return () => stop.abort();
	});
	const mine = $derived(source?.src === src ? source : null);

	let cropping = $state.raw<{ picture: ImageBitmap; type: string } | null>(null);
	let failed = $state(false);
	let sending = $state(false);
	async function crop() {
		failed = false;
		const blob = mine?.blob;
		if (!blob) return;
		try {
			cropping = { picture: await createImageBitmap(blob), type: blob.type };
		} catch {
			failed = true;
		}
	}
	async function put(file: File, more: (url: string) => Record<string, unknown>) {
		const picture = followImage(editor, image);
		try {
			const { url } = await upload!(file);
			// Known without asking the server; the button "Crop" keeps the focus it gets back.
			source = { src: url, blob: CROP_TYPES.includes(file.type) ? file : null };
			if (!picture.change(more(url))) throw new Error('The picture is gone');
		} finally {
			picture.stop();
		}
	}
	/** The letters in the picture stay as large as they were. */
	const saveCrop = (file: File, share: number) => {
		const width = attrs.width ? Math.max(40, Math.round(attrs.width * share)) : null;
		return put(file, (url) => ({ src: url, width }));
	};
	let picker = $state<HTMLInputElement>();
	async function replace(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = '';
		if (!file) return;
		failed = false;
		sending = true;
		try {
			await put(file, (url) => ({ src: url }));
		} catch {
			failed = true;
		} finally {
			sending = false;
		}
	}
	const noFile = $derived(disabled.picture ?? (upload ? undefined : L.imageUploadDisabled));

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
<span class="rt-tb-sep"></span>
<span class="rt-image-buttons" role="group" aria-label={L.imagePlace}>
	{#each IMAGE_PLACES as place (place)}
		<Button
			variant="ghost"
			size="sm"
			shape="square"
			class={placeOf(image.node) === place ? 'rt-tb-active' : ''}
			disabled={Boolean(attrs.uploading)}
			disabledReason={disabled.picture}
			title={L[PLACES[place]]}
			ariaLabel={L[PLACES[place]]}
			ariaPressed={placeOf(image.node) === place}
			onclick={() => changeImage(editor, { place: storedPlace(place) })}
		>
			<Icon name={PLACES[place]} registry={richtextIcons} />
		</Button>
	{/each}
</span>
<span class="rt-tb-sep"></span>
<span class="rt-image-buttons">
	<Button
		variant="ghost"
		size="sm"
		disabled={Boolean(attrs.uploading) || sending || (Boolean(upload) && !mine)}
		disabledReason={noFile ?? (mine && !mine.blob ? L.imageCropOnly : undefined)}
		aria-haspopup="dialog"
		onclick={crop}
	>
		<Icon name="crop" registry={richtextIcons} size="1rem" />
		{L.imageCrop}
	</Button>
	<Button
		variant="ghost"
		size="sm"
		disabled={Boolean(attrs.uploading)}
		loading={sending}
		disabledReason={noFile}
		onclick={() => picker?.click()}
	>
		<Icon name="replace" registry={richtextIcons} size="1rem" />
		{L.imageReplace}
	</Button>
</span>
{#if disabled.picture}<span class="rt-line-note">{disabled.picture}</span>
{:else if failed}<span class="rt-line-note rt-line-failed" role="alert">
		{L.imageUploadFailed}
	</span>{/if}
<input
	type="file"
	accept="image/png,image/jpeg,image/gif,image/webp"
	class="rt-hidden-input"
	tabindex="-1"
	aria-hidden="true"
	bind:this={picker}
	onchange={replace}
/>
{#if cropping}
	<ImageCrop {...cropping} {L} onsave={saveCrop} onclose={() => (cropping = null)} />
{/if}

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
