# 01. The look of the text (0.20.0)

Files are under `packages/svelte-admin-kit/src/lib/richtext/`.

## Step 1. Headings, lists, links in the editor (D1, D2, D16)

`richtext.css` already styles `p`, `pre` and `blockquote` under `.rt-content .ProseMirror`. Add there, with the values of Tracker's
saved text (`.md-preview`), so that nothing moves after saving:

| Element | Style |
|---|---|
| `h1` / `h2` / `h3` | 1.5rem 700 / 1.25rem 700 / 1.1rem 600, margin `0.6em 0 0.4em` |
| `h4`–`h6` | 600, the same margin |
| `ul`, `ol` | `disc` / `decimal`, `padding-left: 1.5em`, margin `0.5em 0` |
| `a` | `var(--sak-link-text)`, underlined. A mention is an `a` too and keeps its own look: `:not([data-type='mention'])` |
| `hr` | 1px `var(--sak-border)`, margin `1em 0` |
| `p` | margin `0.5em 0` in place of `0.3rem 0`; none above the first and below the last block in a table cell |

- **Not in `content.css`.** The app loads that file after its own styles and at equal weight, so it would override `.md-preview`.
- **Parts drawn by the app** (Tracker's charts inside a document) must keep their own look. Every new rule ends with
  `:not(:where([data-rt-plain], [data-rt-plain] *))`. `:where` adds no weight. The app sets `data-rt-plain` on such an element. README: one paragraph.
- `ul[data-type='taskList']` is excluded from the `ul` rule.

## Step 2. Checklists, for the editor and the saved text (D5, D6)

In `content.css` the rules use descendant selectors, so they also hit lists inside a task. Make them children:

- `ul[data-type='taskList'] li` → `ul[data-type='taskList'] > li`, for the `flex` and for everything below it.
- Struck-through text cannot be switched off in a child, so it goes only onto the task's own paragraphs:
  `ul[data-type='taskList'] > li[data-checked='true'] > div > p`. The same for `opacity`.
- `> div` also gets `min-width: 0`, or a long word or a table widens the page.

## Step 3. Checkboxes of a saved text (D7)

- `extensions.ts`: `TaskItem.extend({ renderHTML })` gives the `input` the attribute `disabled`. The editor has its own drawing of a
  task (a node view), so its checkboxes keep working.
- The same HTML goes to the clipboard. `parseHTML` reads `data-checked`, so copy and paste between texts keeps the ticks; a test holds this.
- The n-th `li[data-type='taskItem']` of the HTML is the n-th `taskItem` of the document. An app that saves a tick may rely on that; a test and the README say so.

## Step 4. Collapsible sections (D3)

tiptap draws `<div data-type="details"><button></button><div><summary>…`. The button has no content and no style.

- `richtext.css`: the box becomes a grid (`auto 1fr`). The button is 1.5rem square with a triangle made in CSS that turns under `.is-open`,
  a visible focus ring, and no motion under `prefers-reduced-motion`. `summary` loses its list marker, which stands outside the box today.
- `extensions.ts`: option `detailsLabels`, used in `renderToggleButton` for `aria-label`, and `aria-expanded`. New labels `detailsExpand`
  ("Expand section") and `detailsCollapse` ("Collapse section").
- An empty title shows the label `detailsSummaryPlaceholder`, which exists and is used nowhere.
- New `detailsInsert.ts`: `insertDetails(editor, range?)` for the toolbar and the `/` menu. It runs `setDetails()`, then opens the new section
  through its button. `persist` stays off: it would add an attribute to the stored text.
- In a read-only editor the button works too.

## Tests

- `styleRules0200.test.ts`: the rules above as text, as in `styleRules0131.test.ts`; no rule of `content.css` names a bare `li` below a task list.
- `richtext0200.dom.test.ts`: the button has a name and changes `aria-expanded`; an inserted section is open, a loaded one closed; the
  checkbox works in the editor.
- `rendered0200.test.ts`: `disabled` in the saved HTML; the HTML of a ticked task parsed again is still ticked.
- Browser: the computed style of every element in the table is equal in the editor and in `.md-preview`.
