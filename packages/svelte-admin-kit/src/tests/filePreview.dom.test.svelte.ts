import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import FilePreview from '../lib/overlay/FilePreview.svelte';
import type { FilePreviewItem, LoadPdf, PreviewPdf } from '../lib/overlay/filePreview';

const labels = {
	close: 'Close',
	previous: 'Previous',
	next: 'Next',
	download: 'Download',
	loading: 'Loading',
	unsupported: 'No preview',
	failed: 'Cannot be opened',
	fullSize: 'Full size',
	page: (n: number, of: number) => `Page ${n} of ${of}`
};
const image: FilePreviewItem = { key: 'a', name: 'a.png', kind: 'image', src: '/a' };
const video: FilePreviewItem = { key: 'v', name: 'v.mp4', kind: 'video', src: '/v' };
const pdf: FilePreviewItem = {
	key: 'p',
	name: 'p.pdf',
	kind: 'pdf',
	src: '/p',
	downloadHref: '/p?dl'
};
const zip: FilePreviewItem = {
	key: 'z',
	name: 'z.zip',
	kind: 'other',
	src: '/z',
	downloadHref: '/z'
};

let app: Record<string, unknown> | undefined;
let props: { items: FilePreviewItem[]; index: number | null; labels: object; loadPdf?: LoadPdf };
let observers: { cb: IntersectionObserverCallback }[];

function show(items: FilePreviewItem[], index: number | null = 0, loadPdf?: LoadPdf) {
	const p = $state({ items, index, labels, loadPdf });
	props = p;
	app = mount(FilePreview, {
		target: document.body,
		props: {
			get items() {
				return p.items;
			},
			get index() {
				return p.index;
			},
			set index(v) {
				p.index = v;
			},
			labels,
			loadPdf
		}
	});
	flushSync();
}
const settle = async () => {
	for (let i = 0; i < 8; i++) await tick();
	flushSync();
};
const dialog = () => document.querySelector('dialog')!;
const find = <T extends Element>(s: string) => document.querySelector<T>(s);
const press = (key: string, target: EventTarget = document.body) => {
	target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
	flushSync();
};

beforeEach(() => {
	observers = [];
	// jsdom has <dialog> without its methods, and neither media nor observers.
	HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
		this.setAttribute('open', '');
	};
	HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
		if (!this.hasAttribute('open')) return;
		this.removeAttribute('open');
		this.dispatchEvent(new Event('close'));
	};
	HTMLMediaElement.prototype.pause = vi.fn();
	HTMLMediaElement.prototype.load = vi.fn();
	vi.stubGlobal(
		'IntersectionObserver',
		class {
			constructor(public cb: IntersectionObserverCallback) {
				observers.push(this);
			}
			observe() {}
			disconnect() {}
		}
	);
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	);
});
afterEach(async () => {
	if (app) await unmount(app);
	app = undefined;
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

describe('FilePreview', () => {
	it('is closed with null, opens with a number, and tells when it is closed', () => {
		show([image], null);
		expect(dialog().open).toBe(false);
		props.index = 0;
		flushSync();
		expect(dialog().open).toBe(true);
		expect(find<HTMLImageElement>('img')!.getAttribute('src')).toBe('/a');
		dialog().close();
		flushSync();
		expect(props.index).toBeNull();
		expect(find('img')).toBeNull();
	});

	it('goes round the files with the arrow keys and the buttons', () => {
		show([image, video, zip]);
		press('ArrowRight');
		expect(props.index).toBe(1);
		press('ArrowLeft');
		press('ArrowLeft');
		expect(props.index).toBe(2);
		[...document.querySelectorAll<HTMLElement>('.sak-preview-bar button')][1].click();
		flushSync();
		expect(props.index).toBe(0);
		expect(find('.sak-preview-count')!.textContent).toBe('1 / 3');
	});

	it('has no arrows for one file', () => {
		show([image]);
		expect(find('.sak-preview-count')).toBeNull();
		press('ArrowRight');
		expect(props.index).toBe(0);
	});

	it('leaves the arrow keys to the player, and stops a video', () => {
		show([image, video], 1);
		press('ArrowRight', find('video')!);
		expect(props.index).toBe(1);
		press('ArrowRight');
		expect(props.index).toBe(0);
		expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledOnce();
	});

	it('leaves the arrow keys to a picture at its full size', () => {
		show([image, zip]);
		const img = find<HTMLImageElement>('img')!;
		Object.defineProperties(img, { naturalWidth: { value: 5000 }, naturalHeight: { value: 5000 } });
		img.dispatchEvent(new Event('load'));
		flushSync();
		const button = find<HTMLButtonElement>('.sak-preview-picture')!;
		button.click();
		flushSync();
		expect(button.getAttribute('aria-pressed')).toBe('true');
		press('ArrowRight', button);
		expect(props.index).toBe(0);
		press('ArrowRight');
		expect(props.index).toBe(1);
	});

	it.each([
		['another kind of file', zip, undefined, 'No preview'],
		['a PDF without loadPdf', pdf, undefined, 'No preview'],
		[
			'a PDF that does not open',
			pdf,
			() => ({ ready: Promise.reject(new Error('password')), close: () => {} }),
			'Cannot be opened'
		]
	])('%s shows its name, the reason and the download', async (_, item, load, reason) => {
		show([item], 0, load);
		await settle();
		const note = find('.sak-preview-note')!;
		expect(note.textContent).toContain(item.name);
		expect(note.textContent).toContain(reason);
		expect(find('.sak-preview-download')!.getAttribute('href')).toBe(item.downloadHref);
	});

	it('says so for a damaged picture, and tries again when opened again', () => {
		show([image, zip]);
		find('img')!.dispatchEvent(new Event('error'));
		flushSync();
		expect(find('.sak-preview-note')!.textContent).toContain('Cannot be opened');
		dialog().close();
		flushSync();
		props.index = 0;
		flushSync();
		expect(find('img')).not.toBeNull();
	});

	it('draws a page of a PDF only when it is near', async () => {
		const draw = vi.fn(() => ({ done: Promise.resolve(), cancel: () => {} }));
		const file: PreviewPdf = {
			pageCount: 3,
			pageSize: async (n) => ({ width: 100, height: n === 2 ? 50 : 140 }),
			draw
		};
		Object.defineProperty(HTMLElement.prototype, 'clientWidth', { value: 600, configurable: true });
		const close = vi.fn();
		show([pdf, zip], 0, () => ({ ready: Promise.resolve(file), close }));
		await settle();
		const pages = [...document.querySelectorAll<HTMLElement>('.sak-preview-page')];
		expect(pages.map((p) => p.style.aspectRatio)).toEqual(['100 / 140', '100 / 50', '100 / 140']);
		expect(draw).not.toHaveBeenCalled();
		observers[1].cb(
			[{ isIntersecting: true } as IntersectionObserverEntry],
			{} as IntersectionObserver
		);
		flushSync();
		await vi.waitFor(() => expect(draw).toHaveBeenCalledOnce());
		expect(draw).toHaveBeenCalledWith(2, expect.any(HTMLCanvasElement), 600);
		press('ArrowRight');
		expect(close).toHaveBeenCalledOnce();
		delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
	});

	it('closed while a PDF loads: frees it and says nothing', async () => {
		let reject: (reason: Error) => void = () => {};
		const close = vi.fn(() => reject(new Error('destroyed')));
		show([pdf], 0, () => ({ ready: new Promise((_, no) => (reject = no)), close }));
		expect(find('.sak-preview-note')!.textContent).toBe('Loading');
		dialog().close();
		await settle();
		expect(close).toHaveBeenCalledOnce();
		props.index = 0;
		flushSync();
		expect(find('.sak-preview-note')!.textContent).toBe('Loading');
	});
});
