# 02. Keys, buttons, menu, links (0.20.0)

New files in `src/lib/richtext/`: `listCommands.ts`, `wrapCommands.ts`, `linkHref.ts`. All three are free of the DOM.

## Step 5. The `/` menu only in normal text (D4, D13)

`buildSlashExtension` passes no `allow`, so tiptap answers "always". Add one. The menu does not open:

- in a block whose type has `spec.code` (a code block);
- in the title of a section (`detailsSummary`);
- in inline code (the mark `code` at the cursor).

`@`, `:` and `[[` already refuse code blocks. Give them the same check for inline code: one helper `suggestionAllowed(state, range)`.

## Step 6. List buttons after Ctrl+A (D8)

The editor always keeps an empty paragraph at the end. Ctrl+A selects it too, so tiptap no longer sees "one list is selected" and wraps
everything again.

- `listCommands.ts`: `withoutTrailingParagraph(state)` returns a selection that ends before that paragraph, when it is empty, last, and not
  the only thing selected.
- `BulletList`, `OrderedList` and `TaskList` are extended so that `toggleBulletList` and its siblings shorten the selection first. The
  toolbar, the `/` menu and the shortcuts (Ctrl+Shift+7/8/9) then all get the fix.
- Result: first press removes the list, second press makes it again. The text is unchanged after any number of presses.

## Step 7. Tab (D9)

A small extension with its own `Tab` and `Shift-Tab`:

| Cursor | Tab | Shift+Tab |
|---|---|---|
| Item that can be nested | nests (as today) | takes it one level up (as today) |
| First item | nothing, focus stays | takes it out of the list (as today) |
| List in a table cell | nests if it can, otherwise next cell | up if it is nested, otherwise previous cell |
| Code block | two spaces, or indents the selected lines (`enableTabIndentation`, `tabSize: 2`) | removes them |
| Elsewhere | leaves the editor | leaves the editor |

- **An open menu goes first.** Tab picks the entry of the `@`, `:`, `/` and `[[` menus, also inside a list. That works today, and a test keeps it.
- Today Tab in a list in a table always goes to the next cell. That row is new behaviour and is named in the CHANGELOG.
- Code block: ArrowDown leads out, as today, so the keyboard is never trapped.

## Step 8. `- [ ] ` makes a task (D14)

After `- ` the cursor is in a list item, where tiptap's rule for `[ ] ` cannot wrap. Add an input rule for `[ ] `, `[] ` and `[x] ` at the start of
the first paragraph of a list item:

- the only item of its list: the list becomes a checklist, ticked for `[x]`;
- an item of a longer list: the text stays as typed, because the rule would turn all its neighbours into tasks.

Backspace right after it gives the typed characters back (`undoInputRule`).

## Step 9. Quote and Callout around lists (D12, D15)

tiptap lifts the innermost block, which inside a list is the list item. `wrapCommands.ts`:

- `wrapNearest(type, attrs)`: tries the selected blocks, then each level outward, and wraps the first range the schema allows. In a list that is the list.
- `unwrapNearest(type)`: finds the nearest frame of that type and puts its whole content in its place. The cursor stays on its character.
- `toggleBlockquote`, `setCallout` and `unsetCallout` use them, so the toolbar, the `/` menu and Ctrl+Shift+B behave alike.
- Changed: a press in a quote of two paragraphs now removes the quote from both, not from one. CHANGELOG.

## Step 10. Links (D10, D11)

`linkHref.ts`: `normalizeLinkHref(input: string): string | null`

| Input | Stored |
|---|---|
| `https://x.y`, `mailto:…`, `tel:…` | as typed |
| `/docs/5`, `#part` | as typed: a page of the app |
| `example.com/a`, `10.0.0.1`, `localhost:3000`, `server:8443/x` | `https://` + input |
| `//x.y` | `https://x.y` |
| `user@x.y` | `mailto:user@x.y` |
| `javascript:…`, `data:…`, `server name`, `intranet` (one word), empty | `null` |

- `null` for a non-empty input shows the new label `linkInvalid` ("This is not a valid link") in the strip under the text, where upload errors
  are. Today nothing happens.
- Nothing selected: the address itself is inserted as linked text, and the cursor stands after it, outside the link. The same for `/link`.
- `Link` gets `defaultProtocol: 'https'` for links found while typing. Links with a scheme are untouched.
- The function is exported, so an app can use it in its own link fields.
- **Links stored earlier stay as they are.** Tracker counts them first (FR-434).

## Tests

- `listCommands.test.ts`, `wrapCommands.test.ts`: states in and out on the real schema, nested lists, table cells, callouts, first and last block;
  each command undone by one undo; each run on a Yjs document (dev dependency `yjs`, `@tiptap/extension-collaboration`).
- `linkHref.test.ts`: every row above, plus spaces, capitals (`HTTPS://`), an IPv6 address and a control character inside `javascript:`.
- `richtext0200.dom.test.ts`: `/` in a code block, inline code and a title gives no menu.
- Browser: all of it by real keys, because jsdom moves no cursor. A pause of 300 ms after the first click: ProseMirror undoes a jump to
  the start within 200 ms of focus, which looks like a defect and is not one.
