import { StringDecoder } from 'node:string_decoder';

import { CliError, EXIT } from './errors.ts';

export interface ReadStdinOptions {
    /** Give up after this many seconds without any input. */
    timeout?: number | undefined;
    /** Called once when nothing has arrived for a while, so that a wait is not mistaken for a hang. */
    onWaiting?: () => void;
}

const WAITING_AFTER_MS = 3000;

/**
 * Buffer piped stdin in full.
 *
 * Streaming it into `fetch` would require `duplex: 'half'`, which drops Content-Length in
 * favour of chunked encoding and makes the body unreplayable across redirects. Large
 * uploads should use `--file` or an `@` item, which stay lazy via `fs.openAsBlob`.
 */
export async function readStdin(options: ReadStdinOptions = {}): Promise<Buffer | null> {
    const input = process.stdin;
    if (input.isTTY) return null;

    const { timeout, onWaiting } = options;
    const chunks: Buffer[] = [];

    const waiting = setTimeout(() => onWaiting?.(), WAITING_AFTER_MS);
    const idle =
        timeout === undefined
            ? undefined
            : setTimeout(() => {
                  input.destroy(new CliError(EXIT.TIMEOUT, `no input on stdin for ${timeout}s`));
              }, timeout * 1000);

    try {
        for await (const chunk of input) {
            clearTimeout(waiting);
            idle?.refresh();
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
        }
    } finally {
        clearTimeout(waiting);
        clearTimeout(idle);
    }

    return Buffer.concat(chunks);
}

/**
 * Ask for a password on the terminal without echoing it.
 *
 * Deliberately without `readline`: its interface echoes every key it sees, raw mode or not.
 */
export async function promptPassword(user: string): Promise<string> {
    const input = process.stdin;
    const output = process.stderr;
    const decoder = new StringDecoder('utf8');

    const wasRaw = input.isRaw === true;
    if (input.isTTY && !wasRaw) input.setRawMode(true);

    // Only now: anything typed before raw mode was on would have been echoed.
    output.write(`password for ${user}: `);

    let onData: ((data: Buffer) => void) | undefined;
    let onEnd: (() => void) | undefined;

    try {
        return await new Promise<string>((resolve, reject) => {
            let value: string[] = [];

            onEnd = () => reject(new CliError(EXIT.USAGE, 'no password was given'));
            onData = (data) => {
                for (const ch of decoder.write(data)) {
                    if (ch === '\r' || ch === '\n') return resolve(value.join(''));
                    if (ch === '\u0004') return onEnd?.(); // Ctrl-D
                    if (ch === '\u0003') {
                        output.write('\n');
                        if (input.isTTY) input.setRawMode(false);
                        process.exit(130); // Ctrl-C
                    }
                    if (ch === '\u007f' || ch === '\b') value.pop();
                    else if (ch === '\u0015') value = []; // Ctrl-U
                    else value.push(ch);
                }
            };

            input.on('data', onData);
            input.once('end', onEnd);
        });
    } finally {
        if (onData) input.off('data', onData);
        if (onEnd) input.off('end', onEnd);
        input.pause();
        if (input.isTTY && !wasRaw) input.setRawMode(false);
        output.write('\n');
    }
}
