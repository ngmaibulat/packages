# Changelog

All notable changes to `@aibulat/svelte-admin-kit`.

The package is pre-1.0: minor versions may change or remove an export. Every such
change is listed here.

## 0.40.0

### Added

- Properties in the rich-text editor: a block of names and values, stored as a table of two columns with `layout: 'properties'`.
  `insertProperties`, `canInsertProperties`, `addProperty` and `propertiesAt` (`./richtext-editor`), a line of tools, and the
  props `propertyNames` (names to propose) and `propertiesNote` of `RichTextEditor`. An older version shows a table.
- `isPropertiesTable`, `PROPERTIES_LAYOUT` and `PROPERTY_SHARES` (`./richtext`) for a program that reads the stored text.

## 0.39.0

### Added

- `FolderSidebar`: `mixed` draws folders and items of one folder as one list by `position`, and `onplace` lets a person change
  that order: a row is dropped between two others, or moved with Alt + ↑ / ↓. `labels.placed` is said to a screen reader.
- `./folders`: `mixedChildren`, `stepPlace` and `dropPlace`, the rules of that order without Svelte.

### Changed

- `FolderSidebar`: the row into which something would be dropped is also filled.

## 0.38.0

### Added

- `TriStateFilter` (`./controls`): a filter in which every value is Default, Include or Exclude, with a search for a long list.
- `FilterPanel` (`./controls`): filters in groups, described as data: three states, a select, or a yes/no button.
- `FilterFlag` (`./controls`): a yes/no filter as one button, with a number.
- `./filters`: the rule of the three states and its text for an address, without Svelte, for a server too.

## 0.37.0

### Added

- `FolderSidebar` (`./layout`): a tree of folders and items in a panel beside the page, with the keyboard, a menu for each row,
  dragging, and its state kept on the device. Below 64rem it is a drawer.
- `FolderPickerDialog` (`./overlay`): "Move to…", the same tree as a list of choices.
- `./folders`: the rules of such a tree without Svelte, for a server too: names, depth, no folder inside itself, paths.
- `isTypingTarget` and `isMacPlatform` (`./layout`), for a shortcut of your own.
- Icons `chevronRight`, `folder`, `folderOpen`, `layers`, `more` and `file`.

## 0.36.0

### Added

- A list pasted from Word becomes a list with the same levels, bullets or numbers, and the same first number: from Word for
  the computer and from Word in the browser. Letters and Roman numbers become 1, 2, 3. A heading with a number stays a heading.

## 0.35.2

### Fixed

- `dragItem` in a zoomed area (a whiteboard): the picture of the dragged element has the zoom of the area. Its box was
  zoomed, but its text had the full size.

## 0.35.1

### Fixed

- A mention that is copied and pasted stays a mention. It came back as a plain link.

## 0.35.0

### Added

- Columns: text beside text, in four layouts. Stored as a `table` of one row with the new attribute `layout`
  (`COLUMN_LAYOUTS`), so a program that does not know them shows a table. In HTML: `table.rt-columns[data-layout]` with
  `role="presentation"`; below 768px one below the other. `columnLayout()` says of a stored table whether it is columns: a
  second row or a merged cell makes it a table again. The "/" menu offers them with the property `columns`; their line of tools
  changes the layout or takes the columns away and keeps the text. No columns inside columns or in a cell. For the app:
  `insertColumns`, `canInsertColumns`, `setColumnLayout`, `removeColumns`, `columnsAt` from `./richtext-editor`.
- Code: with `codeLanguages`, a list of languages with search in the line of tools; with `codeHighlighter`, colours while the
  code is edited. A long line scrolls inside the block and is no longer broken. The kit has neither languages nor a highlighter of its own. The colours are not in the text.
- Paste: checklists of GitLab and GitHub keep their ticks. Plain text becomes a list when every line of it is an item of a
  Markdown list, and there are at least two; `Ctrl+Shift+V` and a block of code always take the text as it is.
- Attributes `caption` of a table (drawn above it as `<caption>`; written with the property `tableCaptions`) and `refId` of a
  table and a picture (`data-ref-id`), for references. `tableCaptionOf`, `TABLE_CAPTION_MAX`, `REF_ID`.
- `disabledTools`: `columns`, `code`, `tableCaption`.

All three attributes are `null` by default and then not stored (`withoutDefaults`). An app that keeps texts written by older
versions of the editor must not let an old open page save such a text: it deletes what it does not know.

## 0.34.0

### Added

- Marks `superscript`, `subscript` and `textColor`, with buttons in the toolbar. `Ctrl+.` and `Ctrl+,` set the first two.
  A colour is one of six names (`data-tc="red"`), never CSS: `TEXT_COLORS`, `isTextColor`, `TEXT_COLOR_HEX`. Each can be read
  on the page and on a callout, in both themes. A program that does not know the marks must not open such a text for editing.
- "Clear formatting", `Ctrl+\`: takes every look off the letters; links and the marks of an app stay. `LOOK_MARKS`.
- A selected picture: its place (left, centre, right, or with the text beside it), "Crop" and "Replace". New attribute
  `place` of the node `image`, `null` by default and then not stored; in HTML it is `data-place`. `IMAGE_PLACES`, `placeOf`.
  Below 768px the text is never beside a picture.
- "Crop" makes a new file in the browser and sends it through `uploadImage`; the part that was cut off is not in it. Only for
  a PNG, JPEG or WebP from the app's own address. The eight handles also move with the arrow keys.

## 0.33.0

### Added

- `RichTextEditor`: one list "Text, Heading 1 … Heading 6" in place of the three heading buttons. `Ctrl+Alt+0` … `6` set
  the kind; pressed twice, they no longer make a heading a paragraph again. All six levels have a look of their own.
- A selected picture has a line of tools below the toolbar: "Description" (`alt`, up to 500 characters, or "only for
  decoration") and "Caption". New attributes of the node `image`: `caption` and `decorative`, both `null` by default and
  then not stored (`withoutDefaults`). With a caption the HTML is `figure.rt-figure` with a `figcaption`; without one it is
  the bare `img` as before. `data-number` of the `figcaption`, or `--rt-number` in the editor, puts a number before it.
- `slashItems` of `RichTextEditor`: lines that the app adds to the "/" menu. Type `AppSlashItem`.
- `disabledTools.picture`: the reason why pictures in the text cannot be changed now.
- `MenuItem.shortcut` and `MenuItem.labelClass`.
- `./richtext`: `captionOf`, `IMAGE_TEXT_MAX`.

### Changed

- The third heading is 17px and bold, so that the fourth has room below it.

## 0.32.1

The release of 0.32.0 stopped before it was published; this is the same content.

### Added

- `FileList` (`./controls`): files that wait, are being uploaded, are ready or failed, with "try again" and "remove".
  It uploads nothing; `FileDropzone` is unchanged and stands above it. Types `FileListItem` and `FileListState`,
  helpers `splitFileName` (a name whose ending is never cut) and `fileKind`.

## 0.31.0

### Added

- `ColorPicker` (`./controls`): one of a few fixed colours, given with their names. Type `ColorOption`.
- `Switch` (`./controls`): on or off at once; busy while the change is saved, and back again when that fails.

## 0.30.2

- With a finger, a `ButtonGroup` of size `xs` is 44 px high like the other sizes: it cuts off what leaves it, so the area that
  can be pressed could not grow alone. In a `Toolbar` a group keeps its height.

## 0.30.1

- `FilterBar`: on a phone the search keeps at least 10rem, and `actions` go to the next line. A checkbox in `quick` stands in
  the middle of the fields beside it.

## 0.30.0

### Added

- Sizes for a finger (`pointer: coarse`): buttons, fields, button groups and tabs are at least `--sak-touch-size` high
  (44px), text in fields is 16px so that an iPhone does not zoom the page, small buttons and checkboxes have a larger
  area to press. Not in a table and not in a `Toolbar`. `--sak-touch-size: 0px` switches it off, for the page or a part of it.
  With a mouse nothing changes, however narrow the window is.

## 0.29.1

- `Combobox`: a caller with one value gets the types of `onchange` again without naming them. Since 0.27.0 its
  parameters were implicitly `any`, which is an error under `strict`. The component is now generic over `multiple`.

## 0.29.0

### Added

- `FilterBar` (`./layout`): the search, the filters and what is active, over a list. On a phone the filters are in a `Sheet`.
- `DateRange` (`./controls`): two date fields with one name. Type `DateRangePreset`.
- Icon `filter`.

## 0.28.0

### Added

- `SelectionBar` (`./data`): the actions for the chosen rows, in the place of the search row, or at the bottom of a phone.
- `SidePanel` (`./layout`): a panel beside the content, with a width that is changed at its edge; a drawer in a narrow window.
- `Skeleton` and `Spinner` (`./feedback`).
- Icon `sidePanel`.

## 0.27.0

### Added

- `Combobox` with `multiple`: several values as chips in the field. Without it nothing changes. New props for it:
  `selectedItems`, `max`, `maxNote`, `removeLabel` and `retryLabel`.
- `MultiSelectDialog` with `search`: the items come from a server.
- `disabledReason` is a named prop of `Menu` and `Popover`. Type `ComboboxChosen`. Icon `lock`.

### Fixed

- `Menu` with a `disabledReason` no longer opens with the arrow keys.
- `Button` with a `disabledReason` does not show its `title` over the reason.

## 0.26.0

### Added

- `FloatingPanel`: a panel of any content tied to an element, a point or a rectangle such as selected text. See "Panels tied
  to something" in the README. With the types `Anchor`, `AnchorRect`, `CloseReason`, `PlacementSide` and `Point`.
- `disabledReason` on `Button` and on the items of `Toolbar`, `Menu` and `ContextMenu`: why it cannot be used now, for the
  mouse, the keyboard, a finger and a screen reader.

### Changed

- `Popover`, `Menu`, `Combobox` and `CheckboxDropdown` close when their button is removed from the page.

## 0.25.0

### Added

- `onbeforeclose` on `Dialog`, `Drawer`, `Sheet` and `MultiSelectDialog`: asked before a person closes the window, for ✕ and
  Escape alike. Until now nothing could stop ✕. See "Asking before a window closes" in the README.
- `Dialog`: sizes `xl` and `full`, with the tokens `--sak-dialog-width-xl` and `--sak-dialog-width-full`.
- Types `BeforeClose` and `DialogCloseReason`.

### Fixed

- `Dialog`: `oncancel` is no longer called when a file field inside the dialog sends its own `cancel`.

## 0.24.0

### Added

- `Toolbar`: tools as data, one stop for Tab with arrows between them; also the bar at the foot of a phone.
- `TilePalette`: many small pictures in groups that fold, with a search.
- `EntryList`: many short texts one after another; Enter adds.
- `Gallery`: choosing one of many by its picture, with categories, a search and a place for details.
- `Sheet`: a dialog from the bottom edge, as high as its content.
- `longPress`: an attachment, the way of a finger to what the right mouse button opens.
- `PersonRow` (with `initials`) and `Countdown` (with `formatCountdown`).

See "Boards and touch" in the README. No new tokens.

### Changed

- `Menu` and `ContextMenu`: items are at least 44px high where the pointer is a finger. Nothing changes for a mouse.

## 0.23.0

### Added

- `FilePreview` in `./overlay`: a window for pictures, PDF and video with arrows to the other files of the list. The app
  gives the PDF library through `loadPdf`. See "Showing files" in the README.
- Tokens `--sak-preview-width` and `--sak-preview-height`.

## 0.22.0

### Added

- `dragItem` in the new `./drag`: an attachment that moves something with the pointer. It tells a click from a drag,
  scrolls at the edges, and Escape cancels it. See "Dragging" in the README.
- `Toast`: `secondaryLabel` and `onsecondary`, a second action. A toast with one action looks as before.

## 0.21.1

### Fixed

- Inline code refuses only the marks of the kit, no longer every mark. An app that adds a mark of its own (a suggestion, a
  comment) can put it on code too. Nothing changes in a stored document.

## 0.21.0

Tables in `RichTextEditor`, and alignment. **The schema has one new attribute**, `textAlign` on `paragraph` and `heading`:
an older version of the kit drops it from a text that it saves. A text without alignment or widths is stored as before.

### Added

- Tools of a table in a line below the toolbar, while the cursor is in one: rows, columns, merge and split, header row and
  column, width, delete. The line keeps its place while the text has a table, so the text does not move. The same tools are
  in the menu of a cell (right-click, the menu key, Shift+F10) and in the menus of the handles at the current row and column.
- Widths of columns: drag an edge, or write the percentage. They are shares of the width of the text, stored in `colwidth`.
  Rendered HTML has them in a `<colgroup>`, with the class `rt-table-sized` on the table (`content.css`).
- `columnShares()` in `./richtext`: the same widths for a PDF or a Word file.
- The size of a new table: squares up to 6 × 8, or two numbers. Also behind `/table`.
- Alignment left, centre and right: three buttons and Ctrl+Shift+L, E, R. In a table it acts on every selected cell.
- `disabledTools`: switches single tools off, each with the reason that is shown. `tableNote`: a snippet at the end of the line.
- `withoutDefaults()` in `./richtext`: a document without the attributes that only say "default".

### Changed

- A table pasted from Excel or a web page keeps its widths and the alignment in its cells, also behind merged cells. Excel's
  picture of the same cells is no longer inserted instead of the table.
- `/table` and the Table button ask for the size; they inserted 3 × 3 at once.

## 0.20.0

Repairs of `RichTextEditor`. Stored documents do not change: no new node, mark or attribute.

### Fixed

- Headings, lists, links, dividers and quotes have their look in the editor. Under a CSS reset such as Tailwind's a list had
  no markers and no indent, and a heading looked like normal text.
- A collapsible section can be opened: its button was 0 × 0 px. A section that was just inserted is open.
- A normal list inside a task has its markers, and a ticked task no longer strikes out its open subtasks. Also in rendered text.
- The "/" menu does not open in a code block, in inline code or in the title of a section. The other menus not in inline code.
- After Ctrl+A a list button removes the list. It used to add an empty item at every press.
- Tab in the first item of a list and in a code block stays in the editor. In code it indents by two spaces.
- An address without a scheme gets `https://` (`mailto:` for an e-mail address). It used to be relative to the page.
- The Link button and `/link` with nothing selected insert the address itself.
- `- [ ] ` and `- [x] ` make a task.

### Changed

- **The checkboxes of rendered text are `disabled`.** An app that stores a tick enables them itself: the n-th
  `li[data-type="taskItem"]` is the n-th `taskItem` of the document.
- Quote and Callout work in a list, on the whole list. Pressed inside a quote or a callout they remove the whole frame, no
  longer one paragraph or item of it.
- Tab in a list inside a table cell nests the item when it can, and only then goes to the next cell.
- Links found while typing get `https://`, no longer `http://`.

### Added

- `data-rt-plain`: put it on an element that the app draws inside a text, and the editor's styles leave it alone.
- `normalizeLinkHref()` in `./richtext`.
- Labels `detailsExpand`, `detailsCollapse` and `linkInvalid`. `detailsSummaryPlaceholder` is now shown in an empty title.

## 0.19.0

### Added

- `TabNav`: arrow buttons at the ends of a strip that does not fit, in both modes. Each one is there only
  while tabs are hidden on its side. Nothing to pass: they are for a mouse only, so they have no name.

### Changed

- `TabNav`'s `class` lands on a new box around the strip, no longer on the strip itself.

## 0.18.0

### Changed (breaking)

The dialogs no longer fall back to English, so a forgotten translation is a type error. Now required:

- `Dialog`: `closeLabel`, unless `showClose={false}`
- `MultiSelectDialog`: `closeLabel`
- `ConfirmDialog`: `confirmLabel`, `cancelLabel` and `closeLabel`, in both layouts

To upgrade, pass the label wherever `svelte-check` reports one missing. To keep the old text, pass
`closeLabel="Close"`, `confirmLabel="Confirm"` and `cancelLabel="Cancel"`.

## 0.17.0

### Added

- `DescriptionList` and `DescriptionItem`: the facts of a record as a real `<dl>`, the value beside its
  term or stacked in columns.
- `Pagination`: the range that is shown, with previous and next as links or buttons. `pageRange()` is
  its arithmetic.
- `CopyButton`: copies, and says whether it worked. `copyText()` does the same from a menu. Both also
  work on plain `http://`, inside a modal dialog too.
- `Disclosure`: a titled part of a page that folds.
- `ProgressBar` for work on its way to done, and `Meter` for a level such as disk use.
- `FilterChips`: the filters in force, each with a × to clear it. Focus moves on when one is removed.
- The icon `copy`.

## 0.16.0

### Added

- `Combobox`: a field for choosing one item from a list too long to scan, with a search box in its
  panel. It takes the `items` themselves, or a `search` function that finds them. It submits with a
  form, and `required` stops the form while nothing is chosen.
- `CheckboxDropdown`: a set of checkboxes folded behind a field-sized button. It opens without
  JavaScript and stays open while a tick reloads the page's data.
- The icon `chevronDown`.

## 0.15.0

### Changed

- **The kit needs Svelte `^5.20.0`.** It already did: 11 components use `$props.id()`, which 5.19
  does not have, while the package said `^5.0.0`.

### Added

- `Popover`: a button with a panel of any content, which stays open while it is used.
- `Menu`: a button that opens a list of actions, choices or links. `ContextMenu` is the same list at
  a point, for a right-click.
- All three are drawn in the browser's top layer, so neither `overflow: hidden` nor a modal dialog
  covers them. Escape closes only the newest one and leaves the dialog around it open.

### Fixed

- `DataTable`: `loading` did nothing visible once there were rows. The old rows are now dimmed, and
  the table and the card list are marked `aria-busy`.
- Right-to-left pages: the chevron of `Select`, the required mark of `Field`, and the dividers of
  `ButtonGroup` and `MultiSelectDialog` are on the correct side.
- The deprecated `class:` directives are gone, and with them 34 build warnings.

## 0.14.1

### Fixed

- `RichTextEditor`: undo and redo could bring back the temporary `blob:` link of an image after its
  upload had finished, and save it.

## 0.14.0

### Changed

- **`./editor` needs `monaco-editor` `^0.58.0`.** Monaco moved the worker file in 0.56, and no import
  works both before and after that. 0.13.3 accepted 0.58 but its editor threw at runtime. The new
  version also brings a DOMPurify without the advisories against the one in 0.55.
- `RecordCard` with `onclick`: the title is the button, stretched over the card. Buttons in `actions`
  no longer trigger the card. A `class` now always lands on the card's `<div>`.
- `Drawer` and `ConfirmDialog` close on the backdrop only if the press also started there. A test that
  sends just a `click` has to send `pointerdown` first.
- `RichTextEditor` no longer calls `onChange` for a `value` or `editable` that the parent set.

### Added

- `RichTextEditor`: `onContentError` and `ariaLabel`, and the labels `editor`, `toolbar` and
  `contentError`.
- Accessibility: a clickable `Tr` can be focused and opened with Enter or Space; `Dialog` and the
  rich-text box have an accessible name; `TabNav` in `tabs` mode can be reached without a `value`.

### Fixed

- `RichTextEditor`: resizing an image that had just been uploaded saved the temporary `blob:` link
  instead of the real one, and the image was lost.
- `RichTextEditor`: content with an unknown node opened as an empty document, and the first edit
  saved that over it. It now shows an error and stays read-only.
- `RichTextEditor`: images can no longer be resized in a read-only editor.
- `TextInput type="number"`: changing `1.05` to `1.07` gave `17`.
- Formatting a Markdown table keeps `\|` escapes and the indentation of a table in a list.
- `MarkdownEditor`: Enter in a list accepts the highlighted @mention and replaces selected text.
- `Toast` closes by itself again after an earlier one was closed with the mouse.
- `Drawer` calls `onclose` once.
- `FileDropzone`: a file dropped while it is disabled or busy is ignored instead of opened.
- `Button` with `href` runs `onclick`, and a disabled one is no longer a working link.
- `ChipList` accepts a list with repeated values.

## 0.13.3

### Changed

- tiptap 3.27.3 → 3.35.3, which includes security fixes in Markdown attribute parsing. An app
  that pins `@tiptap/*` itself must move to the same version.
- The `monaco-editor` peer range is now `>=0.55.0 <0.59.0`.

## 0.13.2

### Fixed

- `RichTextEditor`: removing the editor while it has the focus (a form that closes on Ctrl+Enter,
  for example) no longer throws `state_unsafe_mutation`. The toolbar now updates once per
  microtask instead of inside every transaction; `onChange` is still called at once.

## 0.13.1

### Fixed

- A long word in a label, legend, help or error text of a field (`Field` and everything built on
  it, `Checkbox`, `CheckboxGroup`, `Radio`, `RadioGroup`) and in `PageHeader`'s title and subtitle
  wraps. It used to make the form wider than its dialog or page.

## 0.13.0

Long titles, a dialog section that stays in view, and a character counter. The two additions
are opt-in, no theme token was added, and only a title that did not fit before looks different.

### Added

- `DialogPinned` (`./overlay`): a section at the top of `DialogBody` that stays in view while the
  rest scrolls. A field below it that takes the focus is not hidden behind it. On a screen
  lower than 30rem it scrolls with the rest.
- `TextInput` and `Textarea` `counter` (`true`, or the number of characters it appears from) and
  `counterLabel`: `72 / 80` at the end of the label row. Needs `maxlength`. Its place is
  reserved, so it moves nothing when it appears; a screen reader hears it at the threshold and
  at the limit, not on every key.
- `Field` `labelEnd`: a snippet at the end of the label row, outside the `<label>`.

### Fixed

- A long word in the title of `Dialog`, `Drawer` or `ConfirmDialog` wraps. It used to push the
  close button outside the dialog, and opening it then scrolled the content sideways.

## 0.12.0

A rich-text editor that can edit a shared document. **Nothing existing changes**: every
addition is opt-in, and no theme token was added. The kit gets no new dependency.

### Added

- `RichTextEditor` `extensions`: tiptap extensions added after the kit's own, for example
  `Collaboration` bound to a `Y.Doc`. Read once, when the editor is created.
- `RichTextEditor` `collaboration`: the document lives in shared state, so the editor sets no
  content of its own, never replaces it from `value`, and leaves StarterKit's undo out. The
  Collaboration extension's undo takes its place, so the toolbar's undo and redo still work.
  `value` is now optional.
- `RichTextEditor` `editable` (default `true`): `false` shows the document read-only and hides
  the toolbar; changing it later switches the editor without recreating it.
- `buildRichtextExtensions` option `undoRedo` (default `true`); the schema is the same either
  way, so stored documents read the same.

## 0.11.0

A side sheet and a short message that goes away by itself, both for an app's own tables: a
record opened from a row, and "Row deleted — Undo". **Nothing existing changes look**, and no
theme token was added.

### Added

- `Drawer` `side` (`start`, the default, or `end`) and `width` (any CSS length, default `20rem`,
  still capped at 84vw). The end edge mirrors the border, the safe-area insets and the slide.
- `Toast` (`./feedback`): a message with an optional action (`actionLabel` + `onaction`) and ✕
  (`closeLabel`), `tone` (`neutral`, `success`, `error`), `placement` (`bottom`, `bottom-end`)
  and `duration` (ms, default 6000; 0 keeps it open). The timer stops while the pointer is over
  it or focus is inside it. The live region is always in the DOM, so the message is announced;
  an `error` is announced assertively. `onclose` gets the reason: `timeout`, `dismiss` or
  `action`. Types `ToastTone`, `ToastPlacement`, `ToastCloseReason`.
- Icons `check` and `alertCircle` in `defaultIcons`.

## 0.10.0

The last of the audit's gaps: the widgets the app's setup wizard, sign-in screen, record tabs
and two tables still drew by hand. **Nothing existing changes look**; every addition is opt-in,
and no theme token was added.

### Added

- `TabNav` `mode="tabs"`: an in-page tablist (`role="tab"` buttons, `aria-selected`,
  `aria-controls`, roving `tabindex`, ←/→/Home/End with automatic activation), with
  `tabs`, `bind:value`, `onselect` and `idPrefix`. `tabIds(prefix, key)` gives the panel ids;
  type `TabNavTab`. `items` is now optional (it is only for `mode="links"`, still the default).
- `DataTable`: `sortable` and `header` on a column, `sort` and `onsort` on the table — a header
  button, `aria-sort` and a CSS arrow. Types `DataTableSort`, `DataTableSortDir`.
- `Stepper` `orientation="vertical"`.
- `PasswordPolicy`: `progress` on a rule, and `chips`, `chipsLabel`, `stateLabel`. Type
  `PasswordChip`.
- `ButtonGroup` option `icon` (snippet) and `iconOnly`.
- `Checkbox` `children`, a rich label.
- `Button` `appearance="toggle"`.

## 0.9.0

The second round of gaps from the audit of the app this kit came from: two new components, two
extended ones, and the CSS the app was overriding from outside. **Nothing existing changes look**
unless listed under Changed; every new token defaults to the old appearance.

### Added

- `Chip` (`./data`): a label as a pill, with an optional ×. `onremove` and `removeLabel` come
  together (the type requires the label whenever the button exists). Badge's tones, `custom`
  included; sizes `sm` (the entry chip) and `md` (the bordered read-out chip); `mono`. Types
  `ChipTone`, `ChipSize`, `ChipProps`.
- `Radio` and `RadioGroup` (`./controls`): a `<fieldset role="radiogroup">`, one option per row
  (CheckboxGroup's rule), `bind:value`, options as data or `<Radio>` children, `legend`, `name`,
  `help`, `error`, `disabled`, `required`. The arrow keys are the browser's own. A standalone
  `Radio` takes `name` and `bind:group`. Type `RadioOption`.
- `Alert`: `actions` snippet, and `ondismiss` + `dismissLabel` for a ✕.
- `TextInput`: `reveal`, `revealLabel`, `hideLabel` — a show/hide toggle for `type="password"`.
- `Button`: `underline="always"` for `variant="link"`; tokens `--sak-link-danger-text` and
  `--sak-link-danger-text-hover` for `variant="link" tone="danger"`.
- `--sak-badge-{neutral,info,success,warning,danger,accent,idle,muted}-ring`, each falling back to
  `--sak-badge-ring` (`muted`: to its own edge).
- The `./styles/input-surface.css` export, and `.sak-input`, `.sak-input-select`, `.sak-input-sm`,
  `.sak-input-mono` documented as public classes.
- Icons `eye` and `eyeOff` in `defaultIcons`.

### Changed

- `ChipList` and `ChipSummary` draw their chips with `Chip`. Their boxes are unchanged (checked
  side by side with 0.8.0), with one fix: ChipList's × icon is drawn at its full size. Before,
  the button's default padding squeezed it to about half its width.
- `date`, `time` and `datetime-local` fields show the browser's picker icon. `appearance: none`
  could hide it; it is now dimmed until hover or focus.

## 0.8.0

Four gaps found by an audit of the app this kit came from: places where it still hand-wrote a
control because the kit's version could not do what it needed. **Nothing existing changes look**
unless noted; every new token defaults to the old appearance.

### Added

- `Badge` `tone="custom"`, reading `--sak-badge-custom-bg/-text/-border` from a class or style the
  caller sets. For domain scales the eight tones cannot carry. `Badge` now also passes any other
  attribute (`style`, `aria-*`, `data-*`) to its element.
- `TextInput` and `Select` `size="sm"` (`.sak-input-sm`): the compact field, at Button's `sm`
  height.
- `TextInput` `type="datetime-local"`.
- `--sak-table-head-bg` (transparent) and `--sak-table-head-radius` (0) on `Th`, so a `DataTable`
  header can be a tinted band.
- `ConfirmDialog`:
  - `layout="alert"`: no title bar, a toned disc beside the question, ✕ in the corner. Colours
    `--sak-confirm-mark-bg/-text`, `--sak-confirm-danger-mark-bg/-text`,
    `--sak-confirm-warning-mark-bg/-text`. `mark` snippet to replace the built-in icon.
  - `onclose`, fired however the dialog closed.
  - `closeOnBackdrop` (default `true`).

### Changed

- `ConfirmDialog`, in both layouts: **Cancel takes the initial focus** (Enter must never be the
  destructive answer), **a backdrop click cancels**, and **nothing closes it while `busy`** —
  Escape is refused and the title bar's ✕ is hidden until the request settles.
- `ConfirmDialog`'s message keeps line breaks (`white-space: pre-line`) and wraps long words.

## 0.7.0

Two components for choosing several items from a long list. Nothing existing changed, and no
theme token was added: both use the tokens that already exist.

### Added

- `MultiSelectDialog` (`./overlay`): search on the left, the chosen items on the right; tabs
  below 48rem. Works on a draft of `selected`, so Cancel, Escape and the backdrop change
  nothing; `onapply(ids)` receives the result. Draws at most `cap` matches (default 100) and
  says how many more there are. Every label is a prop; `item`/`selectedItem` snippets replace a
  row's content and `note` adds a line under the search. An id in `selected` with no item is
  kept and shown by its id.
- `ChipSummary` (`./data`): the chosen names as chips, then "+N more", then a slot.
- `multiSelectDefaultFilter`, `MultiSelectItem`, `MultiSelectFilter` (`./overlay`).

## 0.6.0

Seven values that were fixed inside components are now theme tokens. **Every
default is the old value**, so nothing changes until an app sets one.

### Added

- `--sak-btn-font-weight` (600): `Button` and `ButtonGroup`. A `link` button
  keeps its own 500.
- `--sak-card-pad` (1.25rem), `--sak-card-title-size` (1.25rem) and
  `--sak-card-title-weight` (700): `Card`.
- `--sak-page-title-weight` (600) and `--sak-page-subtitle-size`
  (`--sak-font-size-lg`): `PageHeader`. The subtitle no longer has to share a
  size with `lg` controls.
- `--sak-badge-ring` (none): a full `box-shadow` value drawn on every `Badge`
  tone except `muted`, which keeps its own edge.

## 0.5.0

A colour highlight for rich text, and a fix to the `[[` record-link trigger.

### Added

- **Highlight mark.** `RichTextEditor` has a marker button that opens a palette
  of five colours (`HIGHLIGHT_COLORS`: yellow, green, blue, pink, orange) and a
  "Remove highlight" action; `'highlight'` is in `RICHTEXT_MARK_TYPES`. The
  stored mark carries a palette KEY, never CSS — it renders as
  `<mark data-hl="<key>" class="rt-hl rt-hl-<key>">`, a pasted `<mark>` with an
  unknown or missing key falls back to the first colour, and the paint per
  theme lives in `content.css` (light and dark). A consumer's sanitizer can
  therefore allowlist `data-hl` against `HIGHLIGHT_COLORS` / `isHighlightColor`
  instead of letting `style` through. `HIGHLIGHT_HEX` gives the light-theme
  colours as literals for places no stylesheet reaches (an HTML email).
- Labels `highlight`, `highlightRemove`, `highlightYellow` … `highlightOrange`
  (English defaults; override through `labels`).
- Dependency `@tiptap/extension-highlight`, pinned to `3.27.3` like every other
  `@tiptap/*` package.

### Fixed

- The tiptap `[[` record-link trigger no longer opens inside a code block
  (`buildEntitySuggestion`'s own `allow` had replaced tiptap's schema check).
- `setEntitySearch` called without a labeller now falls back to the default
  instead of keeping the previous caller's.

## 0.4.0

Mentions that are not people. A consumer can now link a record — a ticket, a
host, a document — inline in rich text and markdown, through the same mention
node and token a person mention already uses, without the kit learning what
those records are.

### Added

- **`mentionKinds`** on `buildRichtextExtensions` and `RichTextEditor`: render
  styles per mention `kind` (`routeBase`, `prefix`, `className`), merged over
  `DEFAULT_MENTION_KINDS` (`engineer`, `user` — unchanged). Pass the same map on
  the client and the server. New exports `DEFAULT_MENTION_KINDS`,
  `ENTITY_LINK_CLASS` (a blue underlined link, for records), `MentionKindStyle`.
- **A second, async mention trigger.** `RichTextEditor` takes
  `searchEntities(query) => Promise<MentionCandidate[]>` and `entityTrigger`
  (default `[[`, the wiki-link convention — `#` is commonly a hashtag already);
  `MarkdownEditor` takes `searchEntities` and `entityLabel` (trigger `[[`), and
  `setEntitySearch` is exported for direct Monaco users. The markdown token is
  the existing `@[label](kind:id)`, with brackets in a label turned into
  parentheses so the token stays parseable. A consumer that does choose `#` in
  tiptap gets it suppressed at the start of a paragraph (a heading).
- `buildEntitySuggestion` and `RichtextKitOptions.extraMentionSuggestions` for
  wiring further triggers by hand; `MentionCandidate` is exported from both
  editor entries.

### Changed

- A mention of an unknown `kind` still renders as an engineer, but its label
  prefix and class now come from the kinds map (`@` and the pill by default),
  so a stored document renders exactly as before unless a consumer adds kinds.

### Fixed (before release)

- The `[[` trigger no longer opens inside a code block. `buildEntitySuggestion`
  supplied its own `allow`, which replaced tiptap's check that a mention may sit
  at the cursor — bash's `[[ -f x ]]` opened the record search.
- `setEntitySearch(search)` with no label function resets to the default label
  instead of keeping the previous caller's.

## 0.3.1

Two `RecordCard` fixes, both found by looking at the rendered page rather than
at the code. Both were present in the hand-written original 0.3.0 adopted it
from, so neither is a regression — they had just never been seen, because the
component's only use until now was inside a list on a phone.

### Fixed

- **`RecordCard` renders a stray bullet when used standalone.** It was always an
  `<li>`, which is right inside `DataTable`'s `card` snippet — "list, 12 items"
  is what a screen reader should say about a table replacement — and wrong for a
  standalone summary card, where an `<li>` outside a list still draws its
  marker. New `as?: 'li' | 'div'`, defaulting to `li`, so existing callers are
  unaffected.
- **A `Badge` passed in `children` stretched to full width.** `.sak-record` is a
  column flex container, so an inline pill became a bar with its tone as a
  background stripe. Badges are now pulled back to their content width.
  Deliberately not `align-items: flex-start` on the container, which would have
  been the one-line version: block children — a paragraph, a nested list, an
  Alert — are meant to fill, and that rule would have shrunk every one of them.

## 0.3.0

Everything here is additive: no existing prop changes meaning and no export is
removed, so an existing consumer upgrades without edits. One visual change is
called out under "Changed".

The release comes from a second consumer adopting the kit — an app that had
hand-ported it while it was unpublished, and whose port had grown the five
components and the handful of props below. They are folded back in here rather
than left as a fork.

### Added

- **`./data`** — `RecordCard`, one record laid out as a card instead of a table
  row, and `DataTable.card`, the snippet that renders it. Below 40rem a table
  becomes a card list: a nine-column row inside a horizontal scroller is
  technically readable and practically not, because the reader scrolls right to
  find why a row is red and by then the name it belonged to is off the left
  edge. **Both layouts are always in the DOM and CSS picks one** — a `matchMedia`
  listener shows the wrong layout for a frame after every resize. `card` is
  optional, so a table that passes none is unchanged.
- **`DataTable.loading`** (+ `loadingMessage`), which suppresses the empty state
  rather than asserting emptiness before the first fetch returns. On a screen
  whose empty state is a _warning_, the version without this raised an alarm
  about a healthy configuration on every visit and then withdrew it.
- **`./overlay`** — `Drawer`, an edge-anchored panel on the native `<dialog>`,
  for a mobile nav. Separate from `Dialog` rather than a variant of it: the
  geometry is edge-anchored instead of centred, the height fixed instead of
  content-driven, and the close affordance part of the chrome rather than a
  footer button.
- **`Dialog.open` and `ConfirmDialog.open`**, a two-way boolean as an alternative
  to holding the element and calling `showModal()`. It defaults to `undefined`,
  not `false`, and that is load-bearing: a caller using only `bind:dialog` would
  otherwise own a prop permanently reading "closed", and the sync effect would
  race to close the dialog they had just opened by hand.
- **`./controls`** — `ChipList`, multi-value entry as removable chips. A
  comma-separated text box gives no feedback about what was parsed, no way to
  see that a trailing comma produced an empty entry, and no per-value
  validation.
- **`./layout`** — `Stepper`, a static progress rail for a multi-step form.
  Deliberately static: it reports a position, and motion on it would read as
  progress happening.
- **`./feedback`** — `PasswordPolicy`, the live requirement checklist under a
  password field. Shape carries the state as well as colour — unmet is a hollow
  ring, met a filled disc with a check in it — so it reads in greyscale and for
  a red/green colour vision deficiency.
- **`mono`** on `TextInput`, `Textarea` and `Td`: the monospace data face, for
  values a reader compares rather than reads. On `Td` it is a **separate axis
  from `numeric`**, not a synonym — `numeric` pulls a column of figures to the
  end edge, while a monospace id must stay start-aligned.
- **`Badge` gains an `idle` tone**, for "nothing has happened yet". Sharing
  `neutral` with it makes a queue of pending rows read as a queue of unlabelled
  ones.
- **`Icon.label`**, which turns the svg into a named `img` for the case where
  the glyph is the only content of its control. Without it the svg stays
  `aria-hidden`, which remains the right default: most icons sit inside a button
  that already has an `ariaLabel`, and naming both makes a screen reader say the
  same thing twice.
- **New tokens** — `--sak-font-mono`, `--sak-font-size-2xs`,
  `--sak-surface-muted`, `--sak-badge-idle-*`, `--sak-policy-check`, and the
  ten-token `--sak-auth-*` family described in the README.

### Changed

- **`Dialog.closeLabel` and `ConfirmDialog`'s three labels now have defaults**
  and are no longer required props. The no-i18n contract is unchanged — they are
  still props, and an app with a translator should still pass them.
- **`ConfirmDialog`'s confirm button is now solid** where a bare `danger` Button
  is outlined. An outlined delete is right in a table row, where it sits among
  many and a wall of filled red would be alarm noise; it is wrong here, where it
  is the only thing on the surface to press and the outline makes it read as the
  secondary choice next to a Cancel that actually is one.

## 0.2.0

### Added

- **`./layout`** — `PageHeader` (`title`, `subtitle?`, `actions?`, children).
- **`./feedback`** — `Alert` (four tones × two sizes) and `EmptyState`.
  `Alert.live` defaults to **`false`**: an `alert`/`status` role on a message
  that is already on screen at load makes a screen reader announce every
  standing caveat before the user has done anything. Set it only for a message
  that appears _in response_ to an action.
- **`./data`** — `DataTable` (+ `Th`, `Td`, `Tr`) and `Badge`. `DataTable` owns
  the scroll wrapper, the header row and the "no rows" row, whose `colspan`
  comes from `columns.length` rather than a hand-written number. Body rows stay
  with the caller through the `row` snippet, so per-row handlers and states
  remain expressible. Pass `key` whenever rows can be reordered, filtered or
  removed — without it `{#each}` reconciles by index and strands per-row state
  on the wrong record.
- **`./overlay`** — `Dialog`, `DialogBody`, `DialogFooter`, `ConfirmDialog`.
  `DialogBody` takes `as="form"` because a dialog that submits needs the
  `<form>` to carry the body padding; a component that rendered the footer
  itself would push the submit button out of the form it submits.
- `Td`/`Th`/`Tr` forward unrecognised attributes (`title`, `aria-*`, `data-*`)
  to the element.
- `Dialog` gained a `sm` size (28rem) alongside `md`/`lg`.

### Changed

- `defaultIcons` is now declared with `satisfies IconRegistry` instead of a
  `: IconRegistry` annotation. The annotation widened the keys to `string`, so a
  consumer spreading it into its own registry could not derive a literal-union
  icon name from the result. Non-breaking: the value is still assignable to
  `IconRegistry`.
- `TabNav` no longer shows a scrollbar. The strip still scrolls rather than
  wrapping (a tab strip on two lines stops reading as one control), but the
  scrollbar that appeared under the tabs whenever the labels outgrew the
  available width read as page furniture rather than as part of the control.
  What replaces it is a fade on whichever edge has content beyond it, applied
  only while there is something beyond it — implemented as a `mask-image`, not a
  colour gradient, because the strip sits on the consuming app's page
  background, for which the kit has no token, and a mask needs no colour to be
  correct in a light and a dark theme alike. No new `--sak-*` token.
- `TabNav` scrolls the active tab into view on mount and whenever `items`
  changes. With the scrollbar gone, an active tab past the edge would otherwise
  be invisible. It assigns `scrollLeft` rather than calling `scrollIntoView`,
  which would also scroll the page to reach it.
- The root entry (`.`) no longer re-exports `./editor`. That barrel pulls
  `monaco-editor` in at module scope, which made a bare
  `import { Icon } from '@aibulat/svelte-admin-kit'` both SSR-unsafe and heavy.
  The editors are reachable through `./editor` as before. **Breaking** for
  anyone importing an editor from the root entry.

### Fixed

- `styles/theme.css` had fallen ~15 tokens behind the components
  (`--sak-height-*`, `--sak-neutral-*`, `--sak-success-*`, `--sak-warning-*`,
  `--sak-card-border`, `--sak-btn-shadow`, `--sak-disabled-bg/-text`,
  `--sak-font-size-lg`, `--sak-pad-x-lg`), so a consumer following the README
  got different control geometry than intended. It is now a superset of what the
  components read, and `themeTokens.test.ts` asserts that in both directions —
  including that no orphan token is left declared. Three dead tokens
  (`--sak-danger-bg`, `--sak-pad-y-xs`, `--sak-surface-muted`) were removed.

## 0.1.0

Initial extraction: `./controls`, `./icon`, `./editor`, `./richtext`,
`./richtext-editor`.
