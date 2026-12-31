export type FileListState = 'waiting' | 'uploading' | 'done' | 'failed';

export type FileListItem = {
	key: string;
	name: string;
	/** In bytes. */
	size?: number;
	state: FileListState;
	/** 0 to 100, while uploading. Left out when nobody knows. */
	percent?: number;
	/** Why it failed. */
	error?: string;
	/** Makes the name a link. */
	href?: string;
	/** Address of a small picture; without it an icon by the kind of file. */
	thumbnail?: string;
	/** Beside the size, such as who added it. */
	note?: string;
};

/**
 * A name in two parts: the first may be cut by the screen, the second always stays, so that
 * "report-2026-final.pdf" never loses its ending.
 */
export function splitFileName(name: string, keep = 6): { head: string; tail: string } {
	const chars = Array.from(name);
	const dot = chars.lastIndexOf('.');
	// ".gitignore" and "archive.a-very-long-word" have no ending worth keeping whole.
	const ending = dot > 0 && chars.length - dot <= 8 ? chars.length - dot : 0;
	const tail = ending + keep;
	if (chars.length <= tail * 2) return { head: name, tail: '' };
	return { head: chars.slice(0, -tail).join(''), tail: chars.slice(-tail).join('') };
}

export type FileKind = 'picture' | 'text' | 'table' | 'archive' | 'other';

const KINDS: Record<Exclude<FileKind, 'other'>, string> = {
	picture: 'png jpg jpeg gif webp svg bmp heic avif',
	text: 'pdf doc docx odt rtf txt md log json xml yaml yml ppt pptx odp',
	table: 'xls xlsx ods csv tsv',
	archive: 'zip 7z rar tar gz tgz bz2 xz'
};

export function fileKind(name: string): FileKind {
	const ending = /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase();
	for (const [kind, endings] of Object.entries(KINDS))
		if (ending && endings.split(' ').includes(ending)) return kind as FileKind;
	return 'other';
}
