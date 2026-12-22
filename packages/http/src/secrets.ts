/** Headers that are sent on to another site after a redirect. */
const SAFE_ACROSS_SITES = new Set([
    'accept',
    'accept-encoding',
    'accept-language',
    'cache-control',
    'content-language',
    'content-type',
    'pragma',
    'range',
    'user-agent',
]);

/**
 * Whether a header may follow a redirect to another site. Which headers hold a credential
 * cannot be known -- every API invents its own name -- so this lists the ones that do not.
 */
export function isSafeAcrossSites(name: string): boolean {
    return SAFE_ACROSS_SITES.has(name.toLowerCase());
}

const SECRET_NAME = /auth|cookie|credential|key|passw|secret|session|signature|token/i;

/** The value to show for a request header: the scheme of a credential, never the credential. */
export function displayHeader(name: string, value: string): string {
    if (!SECRET_NAME.test(name) || name.toLowerCase() === 'idempotency-key') return value;

    const scheme = /authorization$/i.test(name) ? /^[\w-]+ /.exec(value)?.[0] : undefined;
    return `${scheme ?? ''}********`;
}

/** Take the credentials out of a URL, and return them as an `Authorization` value. */
export function takeCredentials(url: URL): string | undefined {
    const { username, password } = url;
    if (username === '' && password === '') return undefined;

    url.username = '';
    url.password = '';
    return basicAuth(decode(username), decode(password));
}

function decode(text: string): string {
    try {
        return decodeURIComponent(text);
    } catch {
        return text;
    }
}

export function basicAuth(user: string, password: string): string {
    return `Basic ${Buffer.from(`${user}:${password}`, 'utf8').toString('base64')}`;
}

/** For messages about a URL as the user typed it, which may not even parse. */
export function hideCredentials(raw: string): string {
    return raw.replace(/^([a-z][a-z0-9+.-]*:\/\/)?.*@/i, '$1***@');
}
