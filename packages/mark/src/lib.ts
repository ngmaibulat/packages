import { Marked } from 'marked'
import { markedTerminal } from 'marked-terminal'

// An instance of its own: `marked.use()` would change `marked` for everybody
// who imports this package.
const marked = new Marked(markedTerminal())

/** Render Markdown as text with ANSI escape sequences, for a terminal. */
export function render(markdown: string): string {
    return marked.parse(markdown, { async: false })
}
