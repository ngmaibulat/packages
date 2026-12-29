# 03. Paste of lists (0.21.0)

New folder `src/lib/richtext/paste/`, pure functions, wired into `editorProps` of `RichTextEditor.svelte`. Built after 0.20.0.

## Step 1. HTML from GitLab and GitHub (D17)

`taskLists.ts`, called from `transformPastedHTML`. The HTML is parsed with `DOMParser`, which runs nothing and loads nothing.

- An `li` whose first element (directly, or in its first `p` or `label`) is `input[type=checkbox]` becomes a task with its tick; its `ul` or `ol`
  becomes a checklist; the `input` is removed.
- A list with both kinds: items without a checkbox become unticked tasks, since one list holds one kind.
- HTML copied from our own texts has `data-type="taskList"` and is left alone.

## Step 2. HTML from Word (D18)

`wordLists.ts`, only when the HTML has `mso-list`.

- Neighbouring paragraphs with `mso-list: lN levelM lfoK` form one list; `M` is the depth; a new `lfoK` begins a new list.
- The marker is the span `mso-list:Ignore`. A digit or a letter with `.` or `)` means numbers, anything else bullets. The span is removed.
  The first number gives `start`.
- A jump from level 1 to 3 nests by one level: the schema has no item without a paragraph.
- A paragraph without `mso-list` ends the list.
- **Needed from the owner:** two or three real lists copied from the Word in use, saved as test data with neutral words. The rules above come from
  the known format and were not checked against that Word.

## Step 3. Markdown as plain text (D19)

`markdownLists.ts`, called from `clipboardTextParser`: only for a clipboard without HTML, never in a code block, never for Ctrl+Shift+V.

- Acts only if there are at least two lines and **every** non-empty line is an item (`- `, `* `, `+ `, `1. `, `1) `, `- [ ] `, `- [x] `) or an indented
  continuation of one. Otherwise the text goes in as today.
- Depth comes from the indent (two spaces, four spaces or a tab). At one level, bullets followed by numbers begin a new list.
- Different bullet signs at one level (`-` and `+`) mean a diff, not a list: the whole text stays plain.
- Inside an item, bold, links and code stay as typed. This is not a Markdown importer.
- Limits: 2,000 lines and 10 levels; above that, plain text.

## Tests

- One file of test data per source, with the expected document: GitLab, GitHub, Word (real samples), Google Docs, LibreOffice, our own text.
- Must stay plain: a log with `- ` in some lines, a YAML list with keys below it, a diff (`-` and `+` lines), a command with `--flag`, one line `- a`.
  A YAML list of plain values looks exactly like a Markdown list and becomes one; one Ctrl+Z takes the paste away, and Ctrl+Shift+V avoids it.
- Hostile HTML (`onerror`, `javascript:` links, unclosed tags) through each step: nothing runs, and the schema still decides what goes in.
- Browser: real paste in Chromium and Firefox, into an empty text, an item, a table cell and a code block.
