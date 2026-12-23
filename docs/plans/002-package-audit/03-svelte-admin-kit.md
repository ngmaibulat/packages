# 3. `@aibulat/svelte-admin-kit`

**Status:** released as `svelte-admin-kit@0.14.0` (2026-12-23). [Audit](../004-plan-audit/README.md). All findings reproduced and are fixed, and were
checked again in headless Chromium. No worker import works on both Monaco 0.55 and 0.56 or later, so
`./editor` requires `^0.58.0`; 0.56 and 0.57 are not allowed because they were not tested.

Paths are relative to `packages/svelte-admin-kit/src/lib/`. "Browser" findings were reproduced with
real input in headless Chromium.

## Findings

| # | | Finding | Location |
|---|---|---|---|
| 1 | C | **`./editor` breaks with Monaco 0.58**, which `0.13.3` started allowing. Its `exports` map no longer resolves the worker path. The consumer's build succeeds, then the page throws. | `editor/monacoSetup.ts:22` |
| 2 | C | Resizing a just-uploaded image writes back the old attributes: a revoked `blob:` link and `uploading: true` (browser; cause confirmed in the code) | `richtext/resizableImage.ts:75` |
| 3 | A | Number fields corrupt edits: `1.05`, Backspace, `7` gives `17` (browser) | `controls/TextInput.svelte:129-138` |
| 4 | A | Toasts stop closing by themselves after one is closed with the mouse (browser) | `feedback/Toast.svelte` |
| 5 | A | Selecting text and releasing on the backdrop closes `Drawer` and `ConfirmDialog`; `Drawer` fires `onclose` twice (browser) | `overlay/Drawer.svelte`, `overlay/ConfirmDialog.svelte` |
| 6 | A | In a list, Enter adds a bullet instead of accepting an @mention, and does not replace selected text (browser) | `editor/MarkdownEditor.svelte` |
| 7 | A | Unknown content gives a blank editor, and the first edit then saves the blank document | `richtext/RichTextEditor.svelte` |
| 8 | A | Read-only editors still allow image resizing; resetting `value` fires `onChange` | `richtext/RichTextEditor.svelte` |
| 9 | A | Formatting Markdown tables loses `\|` escapes, a second format drops the last cell, and tables in lists lose indentation | `editor/formatMarkdownTables.ts` |
| 10 | A | Dropping a file on a disabled or busy `FileDropzone` is not prevented, so the browser would open the file | `controls/FileDropzone.svelte` |

**Smaller (A):** `Button` with `href` ignores `onclick`, and a disabled link still works; `RecordCard`
nests buttons, so "delete" also triggers the card; `ChipList` throws on duplicate values.

**Accessibility (A):** clickable `Tr` has no keyboard support; `Dialog` and the rich-text box have no
accessible name; `TabNav` without a `value` cannot be reached with Tab.

## Work, in order

1. **Stopgap (since replaced by step 5):** the Monaco peer range went back to `^0.55.0`.
   **Trade-off:** Monaco 0.55 bundles DOMPurify 3.2.7, which has known advisories, one of them rated
   high; 0.58 bundles a newer one. So do step 5 soon rather than last.
2. **Saved data (2, 3, 7, 8, 9):**
   - `resizableImage`: refresh `node` in `update()`, or read the current node when the resize ends
   - `TextInput`: keep the typed text while the field is focused, and do not rewrite it from the number
   - `RichTextEditor`: report content it cannot load, and do not emit over it
   - Table formatting: respect escapes and indentation. Formatting twice must change nothing.
3. **Interaction (4, 5, 6, 10):** close overlays only when the press *started* on the backdrop, and
   reset the toast hover state on close.
4. **Accessibility and the smaller items.**
5. **Monaco 0.58 properly:** `monaco-editor/editor/editor.worker.js` resolves on 0.58 but was not
   checked on 0.55. Find one import that works on both, or require 0.58 in a minor release. Test 0.56
   and 0.57 before allowing them.

## Tests

- **Consumer build:** a small Vite app that imports `./editor`, asserting that the build emits an
  editor worker. Run it for each supported Monaco version. The build alone passes when this is broken.
- Component tests in the existing `dom` project for findings 2, 3, 4, 5, 7, 8 and 10
- Formatting tables twice gives the same result as once
