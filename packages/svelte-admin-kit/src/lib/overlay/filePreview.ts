export type FilePreviewItem = {
	key: string;
	name: string;
	/** `other` shows the name and a way to download it. */
	kind: 'image' | 'pdf' | 'video' | 'other';
	src: string;
	downloadHref?: string;
};

/** An open PDF. The kit has no PDF library: the app wraps the one it uses. */
export type PreviewPdf = {
	pageCount: number;
	/** The size of a page as it is shown (from 1), in any unit. */
	pageSize: (page: number) => Promise<{ width: number; height: number }>;
	/** Draw a page `width` CSS pixels wide; the canvas gets its own resolution. */
	draw: (
		page: number,
		canvas: HTMLCanvasElement,
		width: number
	) => { done: Promise<void>; cancel: () => void };
};

export type LoadPdf = (src: string) => {
	/** Rejects for a damaged file or one with a password. */
	ready: Promise<PreviewPdf>;
	/** Frees everything, also while the file is still loading. */
	close: () => void;
};

export type FilePreviewLabels = {
	close: string;
	previous: string;
	next: string;
	download: string;
	loading: string;
	/** A kind of file that has no preview. */
	unsupported: string;
	/** The file did not open: damaged, protected, or not there. */
	failed: string;
	/** The name of the button round a picture. */
	fullSize: string;
	page: (page: number, count: number) => string;
};
