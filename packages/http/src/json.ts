import type { Styles } from './color.ts';

const TOKENS = /"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\],:]|[^\s{}[\],:"]+/g;

/**
 * Re-indent JSON text, optionally coloured.
 *
 * This works on the text and not on a parsed value, because parsing loses data: `JSON.parse`
 * rounds large integers, turns `1e400` into Infinity and keeps only the last of two equal
 * keys. Whole strings are one token, so a brace inside one is never taken for structure.
 *
 * `text` must be valid JSON.
 */
export function formatJsonText(text: string, styles: Styles | null, indent = 2): string {
    const tokens = text.match(TOKENS) ?? [];
    const pad = ' '.repeat(indent);
    const plain = (part: string): string => part;
    const punctuation = styles?.dim ?? plain;

    let out = '';
    let depth = 0;
    const newline = (): string => `\n${pad.repeat(depth)}`;

    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i] as string;
        const next = tokens[i + 1];

        switch (token[0]) {
            case '{':
            case '[':
                if (next === '}' || next === ']') {
                    out += punctuation(token + next);
                    i++;
                } else {
                    depth++;
                    out += punctuation(token) + newline();
                }
                break;
            case '}':
            case ']':
                depth--;
                out += newline() + punctuation(token);
                break;
            case ',':
                out += punctuation(',') + newline();
                break;
            case ':':
                out += `${punctuation(':')} `;
                break;
            case '"': {
                // Shows `\u00e9` as the letter it stands for.
                const readable = JSON.stringify(JSON.parse(token));
                out += ((next === ':' ? styles?.blue : styles?.green) ?? plain)(readable);
                break;
            }
            case 't':
            case 'f':
            case 'n':
                out += (styles?.magenta ?? plain)(token);
                break;
            default:
                out += (styles?.cyan ?? plain)(token);
        }
    }

    return out;
}

/**
 * Pretty-print a value, optionally coloured. With `styles === null` the output is
 * byte-identical to `JSON.stringify(value, null, indent)`.
 */
export function formatJson(value: unknown, styles: Styles | null, indent = 2): string {
    return formatJsonText(JSON.stringify(value) ?? 'null', styles, indent);
}

/**
 * Parse for display. Returns `undefined` when the text is not JSON after all, so the
 * caller can fall back to showing it verbatim instead of swallowing a malformed body.
 */
export function tryParseJson(text: string): { value: unknown } | undefined {
    try {
        return { value: JSON.parse(text) as unknown };
    } catch {
        return undefined;
    }
}
