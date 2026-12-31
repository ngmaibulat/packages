import { mergeAttributes } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import type { Node } from '@tiptap/pm/model';

/** The longest description of a picture. */
export const IMAGE_TEXT_MAX = 500;

/** The picture itself: a caption puts a `figure` round it. */
const imgOf = (element: HTMLElement): HTMLElement =>
	element.tagName === 'IMG' ? element : (element.querySelector('img') ?? element);

const words = (value: unknown): string | null =>
	(typeof value === 'string' && value.replace(/\s+/g, ' ').trim()) || null;

/** The caption that is drawn under the picture, or null. */
export const captionOf = (node: { attrs: Record<string, unknown> }): string | null =>
	words(node.attrs.caption);

// The words of a picture: `alt` is its description for people who do not see it, `decorative`
// says that it needs none, `caption` stands under it. All three are attributes, so a program that
// knows no caption still shows the picture. Without a caption the HTML is a bare `img`, as before.
//
// Image with a persisted `width` attribute (pixels) and an interactive
// corner-drag resize handle. Also carries a transient `uploading` flag used by
// the paste/drop upload flow (RichTextEditor) to mark a placeholder image
// whose src is still a local object URL.
//
// The drag-handle NodeView below is plain-DOM code (no Svelte) but is only
// ever *invoked* by a mounted client-side Editor — server-side rendering
// (@siem/core renderRichTextSafe via @tiptap/html generateHTML) uses
// renderHTML exclusively and never calls addNodeView, so this module stays
// safe to import in Node.
export const ResizableImage = Image.extend({
	addAttributes() {
		return {
			...Object.fromEntries(
				Object.entries((this.parent?.() ?? {}) as Record<string, object>).map(([name, spec]) => [
					name,
					{ ...spec, parseHTML: (element: HTMLElement) => imgOf(element).getAttribute(name) }
				])
			),
			caption: {
				default: null as string | null,
				rendered: false,
				parseHTML: (element) => words(element.querySelector('figcaption')?.textContent)
			},
			decorative: {
				default: null as true | null,
				parseHTML: (element) =>
					imgOf(element).getAttribute('data-decorative') === 'true' ? true : null,
				renderHTML: (attributes) =>
					attributes.decorative ? { alt: '', 'data-decorative': 'true' } : {}
			},
			width: {
				default: null as number | null,
				parseHTML: (element) => {
					const raw = imgOf(element).getAttribute('width');
					const parsed = raw ? Number.parseInt(raw, 10) : NaN;
					return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
				},
				renderHTML: (attributes) => (attributes.width ? { width: String(attributes.width) } : {})
			},
			// Transient upload marker — serialized so an aborted upload's
			// placeholder can be recognized (and dropped) on the next load, but
			// stripped again by the editor once the real URL is swapped in.
			uploading: {
				default: false,
				parseHTML: (element) => imgOf(element).getAttribute('data-uploading') === 'true',
				renderHTML: (attributes) => (attributes.uploading ? { 'data-uploading': 'true' } : {})
			}
		};
	},

	parseHTML() {
		return [
			{
				tag: 'figure',
				// One picture and its caption; a figure with a table or several pictures is its content.
				getAttrs: (element) => {
					const images = element.querySelectorAll('img');
					const src = images[0]?.getAttribute('src');
					return images.length === 1 &&
						src &&
						!src.startsWith('data:') &&
						!element.querySelector('table')
						? null
						: false;
				}
			},
			...(this.parent?.() ?? [])
		];
	},

	renderHTML({ node, HTMLAttributes }) {
		const img = ['img', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes)] as const;
		const caption = captionOf(node);
		return caption
			? ['figure', { class: 'rt-figure' }, img, ['figcaption', {}, caption]]
			: (img as unknown as [string]);
	},

	addNodeView() {
		return ({ node, editor, getPos }) => {
			const container = document.createElement('span');
			container.className = 'rt-image-wrap';

			// The handle belongs to the corner of the picture, not of the caption.
			const frame = document.createElement('span');
			frame.className = 'rt-image-frame';
			container.appendChild(frame);
			const img = document.createElement('img');
			frame.appendChild(img);
			// Its number, if the app counts the figures, is `--rt-number` of the container.
			const caption = document.createElement('span');
			caption.className = 'rt-figcaption';

			const show = ({ attrs }: Node) => {
				if (img.getAttribute('src') !== attrs.src) img.src = attrs.src as string;
				for (const name of ['title', 'width'] as const)
					if (attrs[name]) img.setAttribute(name, String(attrs[name]));
					else img.removeAttribute(name);
				if (attrs.decorative || attrs.alt) img.alt = attrs.decorative ? '' : (attrs.alt as string);
				else img.removeAttribute('alt');
				container.classList.toggle('rt-image-uploading', Boolean(attrs.uploading));
				const text = captionOf({ attrs });
				caption.textContent = text ?? '';
				if (text) container.appendChild(caption);
				else caption.remove();
			};
			show(node);

			// Always created: `editable` can change while the image is on screen.
			// richtext.css hides the handle in a read-only editor.
			const handle = document.createElement('span');
			handle.className = 'rt-image-resize-handle';
			handle.addEventListener('pointerdown', (event) => {
				event.preventDefault();
				event.stopPropagation();
				if (!editor.isEditable) return;
				const startX = event.clientX;
				const startWidth = img.getBoundingClientRect().width;

				const onMove = (move: PointerEvent) => {
					const next = Math.max(40, Math.round(startWidth + (move.clientX - startX)));
					img.width = next;
				};
				const onUp = (up: PointerEvent) => {
					window.removeEventListener('pointermove', onMove);
					window.removeEventListener('pointerup', onUp);
					const finalWidth = Math.max(40, Math.round(startWidth + (up.clientX - startX)));
					const pos = getPos();
					if (typeof pos !== 'number' || !editor.isEditable) return;
					editor
						.chain()
						.command(({ tr }) => {
							// Only the width, here and when this is undone: an upload
							// that finished since has replaced `src`, and the old one is
							// a revoked blob: URL.
							if (tr.doc.nodeAt(pos)?.type.name !== node.type.name) return false;
							tr.setNodeAttribute(pos, 'width', finalWidth);
							return true;
						})
						.run();
				};
				window.addEventListener('pointermove', onMove);
				window.addEventListener('pointerup', onUp);
			});
			frame.appendChild(handle);

			return {
				dom: container,
				update: (updated) => {
					if (updated.type.name !== node.type.name) return false;
					show(updated);
					return true;
				}
			};
		};
	}
});
