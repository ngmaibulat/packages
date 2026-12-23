import { createWriteStream, unlinkSync } from 'node:fs';
import { realpath, rename, stat, unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';

import type { PrintSet } from './args.ts';
import type { Styles } from './color.ts';
import { CliError, EXIT } from './errors.ts';
import { formatJsonText, tryParseJson } from './json.ts';
import { baseType, decoderFor, isJsonType, isTextType, looksBinary } from './mime.ts';
import type { Hop, Prepared, SendResult } from './request.ts';
import { displayHeader } from './secrets.ts';

export interface OutputStream extends NodeJS.WritableStream {
    isTTY?: boolean;
}

export interface RenderContext {
    styles: Styles;
    color: boolean;
    format: boolean;
    print: PrintSet;
    stdout: OutputStream;
    stderr: OutputStream;
}

const UNITS = ['B', 'kB', 'MB', 'GB', 'TB'];

export function formatBytes(bytes: number): string {
    let value = bytes;
    let unit = 0;

    while (value >= 1000 && unit < UNITS.length - 1) {
        value /= 1000;
        unit++;
    }

    const rounded = unit === 0 ? String(value) : value.toFixed(value < 10 ? 1 : 0);
    return `${rounded} ${UNITS[unit]}`;
}

function statusStyle(status: number, styles: Styles): (text: string) => string {
    if (status < 200) return styles.cyan;
    if (status < 300) return styles.green;
    if (status < 400) return styles.cyan;
    if (status < 500) return styles.yellow;
    return styles.red;
}

/** `fetch` does not expose the negotiated protocol version, so this label is synthetic. */
const HTTP_VERSION = 'HTTP/1.1';

function headerLines(entries: [string, string][], styles: Styles): string {
    return entries.map(([name, value]) => `${styles.blue(name)}${styles.dim(':')} ${value}`).join('\n');
}

function responseHeaderEntries(headers: Headers): [string, string][] {
    const entries: [string, string][] = [];

    for (const [name, value] of headers) {
        // Multiple Set-Cookie headers are comma-joined by the iterator, which corrupts
        // cookies containing commas (in Expires, for one). getSetCookie keeps them apart.
        if (name.toLowerCase() === 'set-cookie') continue;
        entries.push([name, value]);
    }

    for (const cookie of headers.getSetCookie()) {
        entries.push(['set-cookie', cookie]);
    }

    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return entries;
}

export function renderRequestHead(prepared: Prepared, ctx: RenderContext): void {
    const { styles } = ctx;

    if (ctx.print.reqHeaders) {
        const target = `${prepared.url.pathname}${prepared.url.search}`;
        ctx.stdout.write(`${styles.bold(prepared.method)} ${target} ${styles.dim(HTTP_VERSION)}\n`);

        const entries: [string, string][] = [['host', prepared.url.host]];
        for (const [name, value] of prepared.headers) {
            entries.push([name, displayHeader(name, value)]);
        }
        entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

        ctx.stdout.write(`${headerLines(entries, styles)}\n`);
    }

    if (ctx.print.reqBody && prepared.bodyPreview !== null && prepared.bodyPreview !== '') {
        if (ctx.print.reqHeaders) ctx.stdout.write('\n');
        ctx.stdout.write(`${prepared.bodyPreview}\n`);
    }

    if (ctx.print.reqHeaders || ctx.print.reqBody) ctx.stdout.write('\n');
}

export function renderStatusLine(response: Response, ctx: RenderContext): void {
    const paint = statusStyle(response.status, ctx.styles);
    const text = response.statusText === '' ? '' : ` ${response.statusText}`;
    ctx.stdout.write(`${ctx.styles.dim(HTTP_VERSION)} ${paint(`${response.status}${text}`)}\n`);
}

export function renderHops(hops: readonly Hop[], ctx: RenderContext): void {
    for (const hop of hops) {
        const notes: string[] = [];
        if (hop.droppedBody) notes.push('body dropped');
        if (hop.droppedHeaders.length > 0) notes.push(`other site, not sent on: ${hop.droppedHeaders.join(', ')}`);

        const suffix = notes.length === 0 ? '' : ` ${ctx.styles.dim(`(${notes.join(', ')})`)}`;
        ctx.stdout.write(`${ctx.styles.dim(`${hop.status} ->`)} ${hop.to}${suffix}\n`);
    }
}

/**
 * Decode `Content-Disposition`, preferring the RFC 5987 `filename*` form, and fall back
 * to the final URL's last path segment.
 */
export function deriveDownloadFilename(headers: Headers, url: URL): string {
    const disposition = headers.get('content-disposition');

    if (disposition !== null) {
        const extended = /filename\*\s*=\s*([^']*)'([^']*)'([^;]+)/i.exec(disposition);
        if (extended?.[3] !== undefined) {
            try {
                return sanitizeFilename(decodeURIComponent(extended[3].trim()));
            } catch {
                // fall through to the plain form
            }
        }

        const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/i.exec(disposition);
        const candidate = plain?.[2] ?? plain?.[1];
        if (candidate !== undefined && candidate.trim() !== '') {
            return sanitizeFilename(candidate.trim());
        }
    }

    const last = url.pathname.split('/').filter((part) => part !== '').pop();
    if (last !== undefined) {
        try {
            return sanitizeFilename(decodeURIComponent(last));
        } catch {
            return sanitizeFilename(last);
        }
    }

    return 'index.html';
}

export function sanitizeFilename(name: string): string {
    // Never let a server choose a path -- only a name in the current directory.
    const base = path.basename(name.replace(/\\/g, '/'));
    const cleaned = base.replace(/^\.+/, '').replace(/[\u0000-\u001f<>:"|?*]/g, '_');
    return cleaned === '' ? 'index.html' : cleaned;
}

/** Pick a name that does not already exist, so a download never clobbers a file. */
async function uniquePath(candidate: string): Promise<string> {
    const { access } = await import('node:fs/promises');
    const dir = path.dirname(candidate);
    const ext = path.extname(candidate);
    const stem = path.basename(candidate, ext);

    for (let counter = 0; counter < 1000; counter++) {
        const attempt = counter === 0 ? candidate : path.join(dir, `${stem}-${counter}${ext}`);
        try {
            await access(attempt);
        } catch {
            return attempt;
        }
    }

    throw new CliError(EXIT.ERROR, `could not find an unused filename near ${candidate}`);
}

/**
 * Save the body. It goes to a temporary file next to the destination first and is renamed
 * once complete, so a failed download leaves the file that was there alone.
 */
async function writeBodyToFile(response: Response, destination: string, ctx: RenderContext): Promise<void> {
    const total = Number(response.headers.get('content-length') ?? '0');
    const showProgress = ctx.stderr.isTTY === true && total > 0;

    let written = 0;
    let lastPaint = 0;
    let received = true;

    // A 204 or a HEAD has no body, which is saved as an empty file.
    async function* body(): AsyncGenerator<Uint8Array> {
        try {
            for await (const chunk of response.body ?? []) {
                yield chunk;
                written += chunk.length;
                const now = Date.now();
                if (!showProgress || (now - lastPaint < 100 && written < total)) continue;
                lastPaint = now;
                const percent = Math.min(100, Math.round((written / total) * 100));
                ctx.stderr.write(`\r${destination}: ${percent}% (${formatBytes(written)}/${formatBytes(total)})`);
            }
        } catch (err) {
            received = false;
            throw err;
        }
    }

    // Follow a symlink, so that it is not the link that gets replaced.
    const target = await realpath(destination).catch(() => destination);
    const existing = await stat(target).catch(() => undefined);
    // A device or a pipe, such as /dev/null, is written to and not replaced.
    const direct = existing !== undefined && !existing.isFile();
    const unique = `${process.pid}-${Date.now().toString(36)}`;
    const partial = direct ? target : path.join(path.dirname(target), `.${path.basename(target)}.${unique}.part`);

    const interrupted = (signal: NodeJS.Signals): void => {
        try {
            if (!direct) unlinkSync(partial);
        } catch {
            // Not created yet.
        }
        process.off(signal, interrupted);
        process.kill(process.pid, signal);
    };
    const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM', 'SIGHUP'];
    for (const signal of signals) process.on(signal, interrupted);

    try {
        const mode = existing === undefined ? 0o666 : existing.mode & 0o777;
        await pipeline(body, createWriteStream(partial, { flags: direct ? 'w' : 'wx', mode }));
        if (!direct) await rename(partial, target);
    } catch (err) {
        if (!direct) await unlink(partial).catch(() => undefined);
        // The connection failed, not the disk.
        if (!received) throw err;

        const code = (err as NodeJS.ErrnoException).code ?? 'unknown';
        throw new CliError(EXIT.ERROR, `cannot write '${destination}': ${code}`);
    } finally {
        for (const signal of signals) process.off(signal, interrupted);
        if (showProgress) ctx.stderr.write('\n');
    }
}

/** Types that are sent bit by bit, and are of no use shown only at the end. */
const LIVE_TYPES = new Set(['text/event-stream', 'application/x-ndjson']);

async function renderBody(result: SendResult, ctx: RenderContext): Promise<void> {
    const { response } = result;
    const contentType = response.headers.get('content-type');
    const isTTY = ctx.stdout.isTTY === true;

    if (response.body === null) return;

    const format = ctx.format && isJsonType(contentType);

    // To a file or another program: the bytes the server sent, as they arrive.
    if (!isTTY && !format) {
        await pipeline(response.body, ctx.stdout, { end: false });
        return;
    }

    if (isTTY && LIVE_TYPES.has(baseType(contentType))) {
        const decoder = decoderFor(contentType);
        for await (const chunk of response.body) {
            ctx.stdout.write(decoder.decode(chunk, { stream: true }));
        }
        return;
    }

    const bytes = Buffer.from(await response.arrayBuffer());

    if (bytes.length === 0) return;

    if (isTTY && ((contentType !== null && !isTextType(contentType)) || looksBinary(bytes))) {
        const label = contentType ?? 'unknown type';
        ctx.stdout.write(ctx.styles.dim(`<binary data: ${formatBytes(bytes.length)}, ${label}>\n`));
        return;
    }

    const text = decoderFor(contentType).decode(bytes);

    if (format) {
        if (tryParseJson(text) !== undefined) {
            ctx.stdout.write(`${formatJsonText(text, ctx.color ? ctx.styles : null)}\n`);
            return;
        }
        // Not actually JSON -- show it verbatim rather than swallowing it.
        if (!isTTY) {
            ctx.stdout.write(bytes);
            return;
        }
    }

    ctx.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
}

export interface RenderOptions {
    output: string | undefined;
    download: boolean;
}

export async function renderResponse(result: SendResult, options: RenderOptions, ctx: RenderContext): Promise<void> {
    const { response } = result;

    if (ctx.print.resHeaders) {
        renderStatusLine(response, ctx);
        renderHops(result.hops, ctx);
        ctx.stdout.write(`${headerLines(responseHeaderEntries(response.headers), ctx.styles)}\n`);
    }

    const saving = options.output !== undefined || options.download;

    if (saving) {
        const destination =
            options.output ?? (await uniquePath(deriveDownloadFilename(response.headers, result.finalUrl)));

        await writeBodyToFile(response, destination, ctx);

        if (ctx.print.resHeaders || ctx.print.meta) {
            ctx.stderr.write(`saved to ${destination}\n`);
        }
        return;
    }

    if (!ctx.print.resBody) {
        await response.body?.cancel().catch(() => undefined);
        return;
    }

    if (ctx.print.resHeaders) ctx.stdout.write('\n');

    await renderBody(result, ctx);
}

/** Timing goes to stderr so that stdout stays pipe-clean regardless of flags. */
export function renderTiming(result: SendResult, ctx: RenderContext): void {
    if (!ctx.print.meta) return;

    const total = Math.round(performance.now() - result.timing.startedAt);
    const headers = Math.round(result.timing.headersMs);

    ctx.stderr.write(ctx.styles.dim(`# ${result.response.status} · ${total} ms (headers ${headers} ms)\n`));
}
