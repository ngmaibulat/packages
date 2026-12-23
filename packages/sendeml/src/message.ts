/** Raw message bytes, taken apart without decoding them. */

export type Field = {
    /** Lower case. */
    name: string;
    /** With its folded lines and line endings, as latin1 so that no byte is lost. */
    raw: string;
};

/** The header fields, and everything from the empty line on. */
export function splitHeader(eml: Buffer): { fields: Field[]; rest: Buffer } {
    const fields: Field[] = [];
    let at = 0;

    while (at < eml.length) {
        const newline = eml.indexOf(0x0a, at);
        const end = newline < 0 ? eml.length : newline + 1;
        const line = eml.toString("latin1", at, end);

        if (/^\r?\n$/.test(line)) {
            break;
        }

        const last = fields.at(-1);

        if (last && /^[ \t]/.test(line)) {
            last.raw += line;
        } else {
            fields.push({ name: line.split(":", 1)[0].trim().toLowerCase(), raw: line });
        }

        at = end;
    }

    return { fields, rest: eml.subarray(at) };
}

/** Whether the message has a DKIM signature of `domain`. */
export function isSignedBy(eml: Buffer, domain: string): boolean {
    return splitHeader(eml).fields.some(({ name, raw }) => {
        if (name !== "dkim-signature") {
            return false;
        }

        const tags = raw.slice(raw.indexOf(":") + 1).replace(/\s+/g, "").split(";");
        return tags.some((tag) => tag.toLowerCase() === `d=${domain.toLowerCase()}`);
    });
}
