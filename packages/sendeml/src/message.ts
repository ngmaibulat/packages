import { parseEnvelope } from "./template/compose.js";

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
            // A byte order mark at the start would hide the first field, which may be Bcc.
            const text = last ? line : line.replace(/^\xef\xbb\xbf/, "");
            fields.push({ name: text.split(":", 1)[0].trim().toLowerCase(), raw: line });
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

/**
 * The recipients in To, Cc and Bcc, and the message without its Bcc, which the
 * others must not see. In a message that was sent on, Resent-To, Resent-Cc and
 * Resent-Bcc say who it is for now, and are used instead. Throws if there is no recipient, or one without an address:
 * skipping it would look like success.
 */
export function takeRecipients(eml: Buffer): { eml: Buffer; rcpt: string[] } {
    const { fields, rest } = splitHeader(eml);
    const rcpt = new Set<string>();
    const resent = fields.some(({ name }) => /^resent-(to|cc|bcc)$/.test(name));
    const sources = resent ? /^resent-(to|cc|bcc)$/ : /^(to|cc|bcc)$/;

    for (const { name, raw } of fields) {
        if (sources.test(name)) {
            const value = Buffer.from(raw.slice(raw.indexOf(":") + 1), "latin1").toString("utf8");

            try {
                parseEnvelope(value.replace(/\r?\n/g, "")).forEach((address) => rcpt.add(address));
            } catch (err: any) {
                const label = name.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
                throw new Error(`Bad recipient in ${label}. ${err.message}`);
            }
        }
    }

    if (rcpt.size === 0) {
        throw new Error("The message has no recipient in To, Cc or Bcc");
    }

    const kept = fields.filter(({ name }) => name !== "bcc" && name !== "resent-bcc").map(({ raw }) => raw);
    return { eml: Buffer.concat([Buffer.from(kept.join(""), "latin1"), rest]), rcpt: [...rcpt] };
}
