/** Text from a stranger, for the screen: it must not be able to control the terminal. */
export function printable(text: string): string {
    return escape(text.replace(/\r\n/g, "\n"), /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g);
}

/** The same for text that has to stay on one line. */
export function printableLine(text: string): string {
    return escape(text, /[\x00-\x1f\x7f-\x9f]/g);
}

/** An error message, which may be a server's answer of several lines. */
export function oneLine(text: string): string {
    return printableLine(text.replace(/\s*[\r\n]+\s*/g, " ").trim());
}

function escape(text: string, characters: RegExp): string {
    return text.replace(characters, (c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, "0")}`);
}
