// What a person types into a link prompt, as an address to store. An address
// without a scheme is relative to the page it stands on, so `example.com` typed
// into a comment would open a page of the app itself.

/** The schemes tiptap's Link accepts. Anything else has no address here. */
const SCHEMES = new Set([
	'http',
	'https',
	'ftp',
	'ftps',
	'mailto',
	'tel',
	'callto',
	'sms',
	'cid',
	'xmpp'
]);

const REST = '(?::\\d+)?(?:[/?#].*)?$';
const LABEL = '[\\p{L}\\p{N}_-]+';
/** example.com, 10.0.0.1, a.b:8080/x */
const DOTTED_HOST = new RegExp(`^${LABEL}(?:\\.${LABEL})+\\.?${REST}`, 'u');
/** localhost:3000, server:8443/x — one word is a host only with a port. */
const HOST_WITH_PORT = new RegExp(`^${LABEL}:\\d+(?:[/?#].*)?$`, 'u');
const IPV6_HOST = new RegExp(`^\\[[0-9a-f:.]+\\]${REST}`, 'i');
const EMAIL = /^[^\s@/:?#]+@[^\s@/:?#]+\.[^\s@/:?#]+$/;

/**
 * The address to store for `input`, or null when it is not one. A page of the
 * app (`/docs/5`) and a place in the page (`#part`) stay as typed.
 */
export function normalizeLinkHref(input: string): string | null {
	const typed = input.trim();
	// Browsers drop tabs and line breaks inside an address: "java\nscript:" runs.
	// eslint-disable-next-line no-control-regex
	if (!typed || /[\u0000-\u001f\u007f]/.test(typed)) return null;

	const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(typed)?.[1]?.toLowerCase();
	if (scheme && SCHEMES.has(scheme)) {
		return typed.length > scheme.length + 1 ? typed.replaceAll(' ', '%20') : null;
	}
	if (typed.startsWith('#')) return typed.replaceAll(' ', '%20');
	// "/\host" is "//host" to a browser.
	if (/^\/(?![/\\])/.test(typed)) return typed.replaceAll(' ', '%20');
	if (typed.includes(' ') || typed.includes('\\')) return null;

	const bare = typed.replace(/^\/\//, '');
	if (EMAIL.test(bare)) return `mailto:${bare}`;
	if (DOTTED_HOST.test(bare) || HOST_WITH_PORT.test(bare) || IPV6_HOST.test(bare)) {
		return `https://${bare}`;
	}
	return null;
}
