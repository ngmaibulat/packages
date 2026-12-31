<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Button from '../controls/Button.svelte';
	import Alert from '../feedback/Alert.svelte';
	import Dialog from '../overlay/Dialog.svelte';
	import DialogBody from '../overlay/DialogBody.svelte';
	import DialogFooter from '../overlay/DialogFooter.svelte';
	import {
		cropped,
		HANDLES,
		isWhole,
		moveFrame,
		moveHandle,
		type Frame,
		type Handle
	} from './crop.js';
	import type { RichtextLabelKey, RichtextLabels } from './labels.js';

	// The dialog "Crop" of a picture. Mounted for one opening. Internal.

	let {
		picture,
		type,
		L,
		onsave,
		onclose
	}: {
		picture: ImageBitmap;
		/** Its MIME type: the new file has the same. */
		type: string;
		L: RichtextLabels;
		/** Stores the new file and puts it into the text; `share` is how wide the part is, 0 to 1. */
		onsave: (file: File, share: number) => Promise<void>;
		onclose: () => void;
	} = $props();

	const size = untrack(() => ({ w: picture.width, h: picture.height }));
	const whole = (): Frame => ({ x: 0, y: 0, ...size });
	let frame = $state.raw(whole());
	// Closed by the dialog itself, which then gives the focus back.
	let open = $state(true);
	let busy = $state(false);
	let failed = $state(false);
	let canvas = $state<HTMLCanvasElement>();
	onMount(() => canvas!.getContext('2d')?.drawImage(picture, 0, 0));

	const NAMES: Record<Handle, RichtextLabelKey> = {
		nw: 'cropTopLeft',
		n: 'cropTop',
		ne: 'cropTopRight',
		e: 'cropRight',
		se: 'cropBottomRight',
		s: 'cropBottom',
		sw: 'cropBottomLeft',
		w: 'cropLeft'
	};
	const percent = (value: number, of: number) => `${(value / of) * 100}%`;

	const ARROWS: Record<string, [number, number]> = {
		ArrowLeft: [-1, 0],
		ArrowRight: [1, 0],
		ArrowUp: [0, -1],
		ArrowDown: [0, 1]
	};
	function onkeydown(event: KeyboardEvent, handle: Handle) {
		const way = ARROWS[event.key];
		if (!way || busy) return;
		event.preventDefault();
		const by = event.shiftKey ? 10 : 1;
		frame = moveHandle(frame, handle, way[0] * by, way[1] * by, size);
	}
	/** A handle, or the frame itself when there is none. */
	function drag(event: PointerEvent, handle: Handle | null) {
		if (busy || event.button !== 0) return;
		event.stopPropagation();
		const target = event.currentTarget as HTMLElement;
		target.setPointerCapture(event.pointerId);
		const from = frame;
		const scale = size.w / (canvas!.getBoundingClientRect().width || 1);
		const move = (e: PointerEvent) => {
			const [dx, dy] = [(e.clientX - event.clientX) * scale, (e.clientY - event.clientY) * scale];
			frame = handle ? moveHandle(from, handle, dx, dy, size) : moveFrame(from, dx, dy, size);
		};
		const done = () => {
			target.removeEventListener('pointermove', move);
			target.removeEventListener('lostpointercapture', done);
		};
		target.addEventListener('pointermove', move);
		target.addEventListener('lostpointercapture', done);
	}

	async function save() {
		busy = true;
		failed = false;
		try {
			await onsave(await cropped(picture, type, frame), frame.w / size.w);
			open = false;
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}
</script>

<Dialog
	bind:open
	size="lg"
	title={L.imageCropTitle}
	closeLabel={L.imageCancel}
	onbeforeclose={() => !busy}
	{onclose}
>
	<DialogBody>
		<div class="rt-crop">
			<div class="rt-crop-stage">
				<!-- As wide as the picture, so that a high one also fits into the window. -->
				<div class="rt-crop-picture" style:--rt-crop-shape={size.w / size.h}>
					<canvas bind:this={canvas} width={size.w} height={size.h}></canvas>
					<div class="rt-crop-shade">
						<div
							style:left={percent(frame.x, size.w)}
							style:top={percent(frame.y, size.h)}
							style:width={percent(frame.w, size.w)}
							style:height={percent(frame.h, size.h)}
						></div>
					</div>
					<!-- The pointer can move it; from the keyboard its handles do the same. -->
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<div
						class="rt-crop-frame"
						style:left={percent(frame.x, size.w)}
						style:top={percent(frame.y, size.h)}
						style:width={percent(frame.w, size.w)}
						style:height={percent(frame.h, size.h)}
						onpointerdown={(e) => drag(e, null)}
					>
						{#each HANDLES as handle (handle)}
							<button
								type="button"
								class="rt-crop-handle rt-crop-{handle}"
								aria-label={L[NAMES[handle]]}
								title={L[NAMES[handle]]}
								onkeydown={(e) => onkeydown(e, handle)}
								onpointerdown={(e) => drag(e, handle)}
							></button>
						{/each}
					</div>
				</div>
			</div>
			<div class="rt-crop-line">
				<span aria-live="polite">
					{L.imageCropRemains} <b>{frame.w} × {frame.h}</b>
					{L.imageCropOf} <b>{size.w} × {size.h}</b>
				</span>
				<span class="rt-crop-keys">{L.imageCropKeys}</span>
				<Button size="sm" disabled={busy} onclick={() => (frame = whole())}>
					{L.imageCropWhole}
				</Button>
			</div>
			<Alert variant="info" size="sm">{L.imageCropWarning}</Alert>
			{#if failed}<Alert variant="error" size="sm" live>{L.imageUploadFailed}</Alert>{/if}
		</div>
	</DialogBody>
	<DialogFooter>
		<Button disabled={busy} onclick={() => (open = false)}>{L.imageCancel}</Button>
		<Button variant="primary" loading={busy} disabled={isWhole(frame, size)} onclick={save}>
			{L.imageCrop}
		</Button>
	</DialogFooter>
</Dialog>
