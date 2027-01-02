# @aibulat/svelte-admin-kit

Reusable Svelte 5 admin-UI primitives, extracted from the SIEM Tracker app. It covers the
controls, the page-level structure around them, and the overlays — see "Roadmap" for what is
deliberately still outside.

## What's in the box

- **`./controls`** — the form and action primitives: `Button`, `ButtonGroup`, `Field`,
  `TextInput`, `Textarea`, `Select`, `Combobox`, `Checkbox`, `CheckboxGroup`, `CheckboxDropdown`, `Radio`, `RadioGroup`, `FileDropzone`, `FileList`,
  `ReorderControls`, `ColumnListEditor`, `TabNav`, `Card`, `CopyButton`, plus the helpers `copyText`, `formatBytes`,
  `fileMatchesAccept` and `toColumnDrafts`. Every string these render is a prop — the package
  carries no translator (see "No i18n" below). `CheckboxGroup` stacks its boxes one per row and
  offers no column count: a horizontal row of checkboxes is what it exists to prevent.
  `RadioGroup` follows the same rule for radios (options as data, or `<Radio>` children; the
  arrow keys are the browser's own).
  `ChipList` is multi-value entry as removable chips, which exists because a
  comma-separated text box gives no feedback about what was parsed and no per-value validation.
- **`./layout`** — `PageHeader` (the `<h1>` + subtitle + actions block a screen opens with),
  `Stepper`, a static progress rail for a multi-step form, and `Disclosure`, a titled part of a page
  that folds.
- **`./feedback`** — `Alert`, `EmptyState`, `PasswordPolicy`, `Toast`, `ProgressBar` and `Meter`. `Alert` has four tones (`info`, `success`,
  `warning`, `error`) and two sizes. **`live` defaults to `false`**: an `alert`/`status` role
  on a message that is already on screen at load makes a screen reader announce every standing
  caveat before the user has done anything, which is worse than silence. Set it only where the
  message appears _in response_ to an action. `Toast` is the message whose screen has moved on
  ("Row deleted — Undo"): up to two actions, a ✕, and a timer that stops while the pointer or
  focus is on it. It is not in the top layer, so show it after a modal dialog closes.
- **`./data`** — `DataTable` (+ `Th`, `Td`, `Tr`, `RecordCard`), `Badge`, and `DescriptionList`,
  `Pagination` and `FilterChips` (see "Small controls"). `DataTable` owns
  three things and no more: the horizontal-scroll wrapper, the header row declared by
  `columns`, and the "no rows" row — whose `colspan` comes from `columns.length` rather than a
  number someone typed. Body rows stay with the caller via the `row` snippet, because that is
  where tables actually differ. Pass `key` whenever rows can be reordered, filtered or removed.
  Pass `loading` so the table does not assert "there is nothing here" before it has been told,
  and `card` (rendering a `RecordCard`) to get the responsive table→cards swap described under
  "Breakpoints". `ChipSummary` is the read-only half of a multi-selection: the first few names
  as chips, "+N more", and a slot for the button that changes them. `Chip` is the one chip all
  of these draw: a label, an optional × (`onremove` + `removeLabel`, which is required with it),
  Badge's tones, and two sizes (`sm`, the entry chip; `md`, the bordered read-out chip).
- **`./overlay`** — `Popover`, `Menu` and `ContextMenu` (see "Popovers and menus"), `FloatingPanel`, and
  `Dialog`, `DialogBody`, `DialogPinned`, `DialogFooter`, `ConfirmDialog`, `Drawer`, `FilePreview` (see "Showing files"), over the native
  `<dialog>` element (which already gives focus trapping, page inertness, Escape-to-close and
  top-layer stacking). `Drawer` takes `side="end"` and a `width` to be a record side sheet
  instead of the navigation drawer. The body and footer are separate components rather than snippets so a
  dialog that submits can wrap both in one `<form>`; `DialogBody` also takes `as="form"` to be
  that form itself. `MultiSelectDialog` chooses several items from a long list: search and
  checkboxes on one side, the chosen items on the other (tabs on a narrow screen). It edits a
  draft and hands it back only on Apply, and draws at most `cap` results (100) so a large
  directory never becomes a thousand rows. The matching, capping and draft moves are exported
  pure (`multiSelectDefaultFilter` and the `MultiSelectItem`/`MultiSelectFilter` types).
- **`./drag`** — `dragItem`, an attachment for moving something with the pointer (see "Dragging").
- **`./icon`** — `Icon`, a lightweight inline-SVG icon component driven by a caller-supplied
  icon registry (`Record<string, string>` of raw inner-`<svg>` path markup), plus
  `defaultIcons`, a small generic set of UI-chrome icons (menu, close, search, arrows, info,
  trash, cornerDownLeft, eye, eyeOff, check, copy, chevronDown, alertCircle).
- **`./editor`** — `MarkdownEditor` and `MjmlSourceEditor`, Monaco-based editor components,
  plus the shared bootstrap (`ensureMonacoConfigured`, `setMentionCandidates`, `monaco`) and
  `formatMarkdownTables`/`buildMarkdownTable`, a dependency-free GFM table pretty-printer used
  as the markdown editor's default document-formatting provider.
- **`./richtext-editor`** — `RichTextEditor`, a tiptap-based rich-text editor (tables,
  callouts, resizable images, `@`-mentions, emoji, slash menu), with its labels
  overridable via `./richtext/labels`. For a shared (Yjs) document pass the Collaboration
  extension in `extensions` and set `collaboration`; `editable={false}` shows it read-only.
  `ariaLabel` names the text box for screen readers. If `value` holds content the editor has no
  extension for, it shows an error, stays read-only and calls `onContentError(error)`.
  The kit does not depend on Yjs: the app brings `yjs` and `@tiptap/extension-collaboration`
  at the same tiptap version as the kit. `disabledTools` switches single tools off, each with a
  reason to show; `tableNote` stands at the end of a table's tools. `slashItems` adds lines of the
  app to the "/" menu.
- **`./richtext`** — the framework-agnostic half of the same kit: `buildRichtextExtensions`
  and the `RICHTEXT_NODE_TYPES`/`RICHTEXT_MARK_TYPES` allowlists, so a **server** can render
  and sanitise the editor's documents against the exact same schema the client wrote them
  with. Imports no Svelte and is safe to evaluate in Node. `normalizeLinkHref` turns what a
  person typed into an address to store. `columnShares` gives the widths of a table's columns
  in per cent, for a file that is not HTML.

Monaco (`./editor`) and tiptap (`./richtext-editor`) must never load together — that is what
the separate subpaths are for.

### Required global stylesheet

If you render stored rich-text content anywhere, import
`@aibulat/svelte-admin-kit/richtext/content.css` **once at your app root**. Read-only content
appears on pages that never load the editor bundle, so its styles cannot ship with the editor.

It styles only what plain HTML has no look for: callouts, task lists, sections, captions of pictures. Headings, lists and
links of rendered text are the app's. The editor brings its own look for them (headings of 24,
20, 17, 16, 15 and 14px, `disc` and `decimal` lists).

- An element that your app draws **inside** the editor, such as a chart, gets `data-rt-plain`. The
  editor's styles then leave it and everything in it alone.
- The checkboxes of rendered text are `disabled`. If your app stores a tick, enable them: the
  n-th `li[data-type="taskItem"]` is the n-th `taskItem` of the document.

## No i18n

Nothing in this package translates anything. Components take their labels as props and report
actions through callbacks, so a consuming app supplies strings from whatever i18n system it
already has. A label that a component needs is required by its type, so a forgotten one fails
`svelte-check` instead of showing English. Where that plumbing gets repetitive, wrap the component once in your own app:

```svelte
<!-- src/lib/components/ui/UploadField.svelte -->
<FileDropzone {...props} browseLabel={t('browse')} clearLabel={t('clear')} />
```

## Peer dependencies

You must install `svelte` (`^5.20.0`) and `monaco-editor` (`^0.58.0`) yourself — both are
peer dependencies, not bundled, so a single copy of each is shared with the rest of your app.

## Important: this package assumes a Vite-based build

`MarkdownEditor`/`MjmlSourceEditor`'s Monaco bootstrap wires up its web worker via Vite's
`?worker` import suffix (`monaco-editor/editor/editor.worker?worker`) — the standard
way to give Monaco a worker without a bundler-specific plugin under Vite. If you're not on
Vite (Webpack, Rollup, esbuild directly), you'll need to configure Monaco's worker loading
yourself before importing anything from `./editor` — see Monaco's own
[webpack](https://github.com/microsoft/monaco-editor/tree/main/samples/browser-esm-webpack)
integration docs for the general shape of what's needed.

## SSR note

`monacoSetup.ts` imports `monaco-editor` at module scope, which breaks server-side rendering
if the module is ever evaluated on the server. **Only ever reach `./editor`'s exports via a
dynamic `import()` inside `onMount` (or an equivalent client-only lifecycle hook), never at
module scope in a server-rendered route/page.** For example:

```svelte
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Component } from 'svelte';

	let MarkdownEditor = $state<Component<any> | null>(null);
	onMount(async () => {
		MarkdownEditor = (await import('@aibulat/svelte-admin-kit/editor')).MarkdownEditor;
	});
</script>

{#if MarkdownEditor}
	<MarkdownEditor value={body} onChange={(v) => (body = v)} />
{:else}
	<textarea bind:value={body}></textarea>
{/if}
```

## Theming

Components ship sensible default styling with **zero required CSS import** — every
`--sak-*` token has a literal fallback baked into the rule that uses it, so the kit looks
finished before you configure anything.
To customize, either pass `size`/`strokeWidth`/`color` props directly, or import
`@aibulat/svelte-admin-kit/styles/theme.css` once at your app root and override its
`--sak-*`-prefixed custom properties:

```css
:root {
	--sak-icon-size: 1.25rem;
	--sak-icon-stroke-width: 1.5;
}
```

The tidiest way to adopt the kit into an app that already has design tokens is to map them
rather than restate them:

```css
:root {
	--sak-primary-bg: var(--btn-primary-bg);
	--sak-surface: var(--surface);
	--sak-focus-ring: var(--focus-ring);
}
```

Because each mapping is a `var()` reference, a dark theme that redefines `--surface` on the
same element updates every `--sak-*` that reads it — you do not need a second block.

The look itself is themable too, not only the colours: corners (`--sak-radius-*`), control heights
(`--sak-height-*`), button weight (`--sak-btn-font-weight`), card padding and title
(`--sak-card-pad`, `--sak-card-title-size`, `--sak-card-title-weight`), page heading
(`--sak-font-size-display`, `--sak-page-title-weight`, `--sak-page-subtitle-size`) and the edge of a
badge. `--sak-badge-ring` takes a whole `box-shadow` value, so one line rings every tone in its own
colour:

```css
:root {
	--sak-badge-ring: inset 0 0 0 1px color-mix(in srgb, currentColor 25%, transparent);
}
```

### Domain scales: the `custom` badge tone

Eight tones cover judgements (`success`, `danger`, …), not domain scales: a work register with nine
statuses or a category A–D needs more hues than that. `tone="custom"` reads
`--sak-badge-custom-bg`, `--sak-badge-custom-text` and `--sak-badge-custom-border` (a whole
`box-shadow` value, `none` by default). Set them on a class of your own and pass it as `class`, so
the scale's colours live in your stylesheet next to the rest of your theme, dark mode included:

```css
.status-reviewing {
	--sak-badge-custom-bg: var(--violet-bg);
	--sak-badge-custom-text: var(--violet-text);
}
```

```svelte
<Badge tone="custom" class="status-reviewing">On review</Badge>
```

### Compact fields, table header bands, the alert confirm

- `TextInput` and `Select` take `size="sm"`: Button's `sm` height, for a field inside dense content
  (an inline-edit panel, a card, a table cell).
- `--sak-table-head-bg` and `--sak-table-head-radius` give a `DataTable` header a tinted band with
  rounded outer corners, for report-style tables. Both default to nothing.
- `ConfirmDialog layout="alert"` drops the title bar and puts a toned disc beside the question
  (`--sak-confirm-{,danger-,warning-}mark-{bg,text}`); pass a `mark` snippet to use your own icon. In
  both layouts Cancel takes the initial focus, a backdrop click cancels, and nothing closes the dialog
  while `busy`.

The `--sak-` prefix is deliberate — it avoids colliding with any unprefixed custom properties
(`--border`, `--surface`, etc.) your own app may already define.

**If you map rather than import, map everything.** An unmapped token silently falls back to the
kit's own literal, and those literals are a light slate palette — so a gap is invisible in light
mode and wrong in dark, which is the worst way for it to fail. The kit's own
`src/tests/themeTokens.test.ts` asserts that `theme.css` lists exactly the tokens the components
read, in both directions; a consuming app that maps tokens instead of importing that file wants
the same assertion over its own stylesheet.

### A pinned dialog section, a character counter (0.13.0)

- `DialogPinned` keeps the first part of a `DialogBody` in view while the rest scrolls. Put it
  first, directly in the form that holds all the fields:

  ```svelte
  <DialogBody>
  	<form>
  		<DialogPinned><TextInput label="Name" bind:value={name} /></DialogPinned>
  		<!-- the other fields -->
  	</form>
  </DialogBody>
  ```

  A sticky element stays only while its parent is in view, so inside one column of a grid it
  would leave with that column. On a screen lower than 30rem it scrolls with the rest.

- `TextInput` and `Textarea` take `counter` with `maxlength`: `true` shows `72 / 80` at the end of
  the label row always, a number shows it from that many characters. The place is reserved, so
  nothing moves when it appears. `counterLabel={(count, max) => …}` is what a screen reader hears
  at the threshold and at the limit. Reaching the limit is not an error: no `aria-invalid`.

### Popovers and menus (0.15.0)

`Popover` is a button with a panel of any content; it stays open while it is used. `Menu` is a button
with a list of actions, and choosing one closes it. `ContextMenu` is that list at a point.

```svelte
<Popover label="Display" align="end" width="20rem">
	<Checkbox label="Show archived" bind:checked={archived} />
</Popover>

<Menu
	label="Actions"
	items={[
		{ key: 'rename', label: 'Rename' },
		{ key: 'delete', label: 'Delete', tone: 'danger', disabled: !empty, hint: 'Not empty' }
	]}
	onselect={(key) => run(key)}
/>
```

- A `MenuItem` can also have an `icon` (a snippet), `checked` (a choice), `href` (a link; `onselect`
  is not called), `separator` (a line above) and `heading` (a caption above).
- Disabled items can still be reached with the keyboard, so that a screen reader can read `hint`.
- `onselect` runs after focus is back on the button. A dialog it opens takes the focus from there and
  returns it there.
- Render `ContextMenu` from a `contextmenu` event, with its `clientX` and `clientY`, and stop
  rendering it in `onclose`. Browsers send that event for Shift+F10 and the menu key too.
- `trigger` replaces the button's text, for an icon; `label` is then its name and tooltip. Other
  attributes go to the button.

### Choosing from a long list (0.16.0)

`Combobox` chooses one item: a field like `Select`, whose panel has a search box. `Select` stays the
right control for a short list, and `MultiSelectDialog` for
many items at once.

```svelte
<Combobox
	label="Owner"
	name="owner"
	items={people.map((p) => ({ id: p.id, label: p.name, sublabel: p.email }))}
	bind:value={ownerId}
	selectedLabel={ownerName}
	noneLabel="Nobody"
	searchLabel="Search"
	emptyLabel="No matches"
	moreResults={(n) => `${n} more`}
/>
```

- `value` is the item's `id`, and `''` for none. `noneLabel` adds the row that clears it.
- `selectedLabel` names a value that is not among the items, such as a deactivated person. The value
  is then still shown, and still submitted.
- At most `cap` rows (100) are drawn; `moreResults` says how many were left out.
- **Items on a server:** pass `search` instead of `items`, with `loadingLabel` and `errorLabel`. It gets
  the text and an `AbortSignal`, runs on opening and 200 ms after typing, and must throw when it fails.
- `filter` replaces the match on label and sublabel. The snippets `option` and `selectedOption` replace
  what a row and the button show.
- An empty `required` field shows the browser's own message as its `error`.
- `variant="bare"` draws only the layout and the arrow; `class` then supplies the look of the button.

**Several values (0.27.0):** with `multiple`, `value` is an array of ids, shown as chips with the search box after them.

```svelte
<Combobox
	multiple
	label="Machines"
	bind:value={ids}
	selectedItems={chosen}
	search={findMachines}
	removeLabel={(name) => `Remove ${name}`}
	searchLabel="Search"
	emptyLabel="No matches"
	loadingLabel="Searching…"
	errorLabel="The search failed"
	retryLabel="Repeat"
/>
```

- The list stays open while choosing. A chosen row keeps its place and has a check mark; choosing it again removes it.
- Backspace in the empty search box goes to the last chip and the next one removes it. The arrows move between chips.
- `selectedItems` names ids that are not among the present results. With `locked` such a chip has no ✕: say why in `help`.
- `max` ends the choice and `maxNote` says so. With `name` the form gets one field for each value.
- A search that fails never removes what was chosen.

`MultiSelectDialog` takes `search` too, with `selectedItems`, `loadingLabel`, `errorLabel` and `retryLabel`. "Select all" is not
shown then, because it would choose only the rows on the screen.

`CheckboxDropdown` folds a `CheckboxGroup` behind a button. `summary` is the button's text and must say
what is chosen, because the boxes are hidden while it is closed.

```svelte
<CheckboxDropdown label="Status" summary={chosen.join(', ') || 'All'}>
	<CheckboxGroup>…</CheckboxGroup>
</CheckboxDropdown>
```

### Small controls (0.17.0)

```svelte
<DescriptionList items={[{ key: 'host', term: 'Host', value: node.host }]}>
	<DescriptionItem term="State"><Badge tone="success">Running</Badge></DescriptionItem>
</DescriptionList>

<Pagination
	{page}
	pageSize={50}
	{total}
	href={(n) => `?page=${n}`}
	label="Log pages"
	rangeLabel={(from, to, total) => `${from}–${to} of ${total}`}
	previousLabel="Previous"
	nextLabel="Next"
/>

<CopyButton text={url} label="Copy" copiedLabel="Copied" errorLabel="Could not copy" />
```

- **`DescriptionList`**: `layout="stacked"` puts values under their terms, in `columns` (2). Below 40rem
  both layouts are one column. An empty value stays empty; write your own dash if you want one.
- **`Pagination`** takes `href` for links or `onpage` for buttons, not both. For a page past the end the
  range is 0–0, and "previous" leads to the last page that has rows.
- **`CopyButton`**: `text` may be a function, which runs on the click. `html` is copied along with it.
  With `shape`, only an icon is drawn. `copyText(text, html?)` resolves to whether it worked; call it
  from a click, because a browser refuses anything else.
- **`Disclosure`** draws no box; put it in a `Card` for one. `ontoggle` is called only when the reader
  folds it, not when `open` changes from outside.
- **`ProgressBar`** without a `value` shows that something is running. `Meter` is for a level. Both take
  a `tone` and do not pick one: where "full" becomes a warning is for you to say.
- **`FilterChips`** only reports: change `chips` in `onremove` and `onreset`.

### Dragging (0.22.0)

```svelte
<li
	{@attach dragItem(() => ({
		disabled: !canMove,
		targetAt: (x, y) =>
			document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-lane]')?.dataset.lane,
		onover: (lane) => (marked = lane),
		ondrop: (lane) => {
			marked = null;
			move(card, lane);
		},
		oncancel: () => (marked = null)
	}))}
>
```

- **Every use needs a way without a mouse**, for example "Move to…" in a menu. `dragItem` has no keyboard way, and a
  finger scrolls instead of dragging.
- The options are a **function**. Do not read reactive values outside it: the attachment would run again and stop the drag.
- `ondrop` or `oncancel` is called at the end of every drag, and nothing else. Escape, a lost pointer, a window that
  loses the focus, an element that goes away and a release on no target are `oncancel`.
- `onmove` gives the distance (`dx`, `dy`) for a bar or an edge. Without `targetAt`, `ondrop` comes on every release.
- `touch: true` lets a finger drag. Only for a small handle that has `touch-action: none`.
- `threshold: 0` for an edge, `scroll: false` where nothing may scroll at the sides, `picture: false` when the element
  itself moves, `cursor` for another cursor.
- A press in a field does not drag, and the innermost `dragItem` takes the press.

### Showing files (0.23.0)

```svelte
<FilePreview
	items={[{ key: '1', name: 'plan.pdf', kind: 'pdf', src: '/files/1', downloadHref: '/files/1' }]}
	bind:index
	{loadPdf}
	{labels}
/>
```

- `index` opens and closes it: a number shows that file, `null` closes. ← and → change the file, except in the video
  player and in a picture at its full size.
- A picture is fitted to the window; a click shows its full size. A video stops when the window closes.
- **The kit has no PDF library.** `loadPdf(src)` returns `ready` (a `PreviewPdf`: the number of pages, their sizes, and a
  way to draw one on a canvas) and `close`, which must also work while the file loads. Pages are drawn when they come into
  sight. Without `loadPdf` a PDF can only be downloaded.
- A file of kind `other`, and one that does not open, shows its name, the reason and the download link. Check rights
  where `src` is served.

### Boards and touch (0.24.0)

```svelte
<Toolbar
	label="Tools"
	orientation="vertical"
	floating
	items={[{ key: 'note', label: 'Note', pressed: tool === 'note' }]}
	onselect={(key, keyboard) => choose(key, keyboard)}
>
	{#snippet icon(item)}<Icon name={item.key} {registry} />{/snippet}
</Toolbar>

<div
	{@attach longPress(() => ({ onpress: ({ x, y }) => (menuAt = { x, y }) }))}
	oncontextmenu={openMenu}
>
```

- **`Toolbar`**: `words="below"` with `size="touch"` is the bar at the foot of a phone. It does not place itself.
  A disabled tool keeps its place and can take the focus. `keyboard` in `onselect` says that there is no pointer position.
- **`TilePalette`**: draw the picture in the `tile` snippet; the name comes from `label`. `keywords` are searched and
  not shown. Set `repeats` on a group of recently used items, or a search finds them twice.
- **`ColorPicker`**: colours are CSS values, so `var(--mine)` follows the theme. Arrows only move; Enter or a click calls
  `onselect`. With `clearLabel` there is a choice without a colour, reported as `''`.
- **`Switch`** works **at once**; a `Checkbox` waits for "Save". `onchange` may return a promise: the switch is busy until it
  ends, and goes back when it is rejected or gives `false`. Say why beside it. `disabledReason` keeps the focus.
- **`EntryList`** only reports: change `entries` in answer. Return `false` from `onadd` to keep a refused text in the field.
- **`Gallery`**: cards are radios. What is chosen stays chosen when a search hides it. `picture` stands on white in both themes.
- **`Sheet`** is for a short task on a phone; `Drawer` is the panel at a side. Put the main action in `footer`.
- **`longPress`** ignores a mouse. Handle `contextmenu` too: a mouse and the keyboard send it. The options are a function.
- **`PersonRow`**: put everything a colour or a `mark` says into `title` too.
- **`Countdown`**: `until` is a moment, not a length. Give `offset` when the moment comes from a server.

### Asking before a window closes (0.25.0)

`Dialog`, `Drawer`, `Sheet` and `MultiSelectDialog` take `onbeforeclose`. It is asked when a **person** closes the window
and answers `true`, `false`, or a promise of one:

```svelte
<Dialog bind:open title="Row" closeLabel="Close" onbeforeclose={() => !changed || askToDiscard()}>
	…
</Dialog>
```

- The reason is `'close'` (✕) or `'escape'` (also the "back" gesture of a phone); `Drawer` and `Sheet` add `'outside'`.
- One question at a time. A promise that is rejected keeps the window open.
- `open = false` and `dialog.close()` are never asked: that is your own decision, for example after saving. So a "Cancel"
  button of your own has to ask by itself. The one of `MultiSelectDialog` does.
- `oncancel` works as before. With both, `onbeforeclose` is first, and `oncancel` hears only of an Escape that was agreed to.

`Dialog` has two sizes for a work area: `xl` (72rem) and `full` (84rem, with a fixed height). Below 40rem they fill the screen.

### Sizes for a finger (0.30.0)

Under a finger (`pointer: coarse`) buttons, fields, button groups and tabs are at least `--sak-touch-size` high, 44px by
default, and text in fields is 16px, so that an iPhone does not zoom the page. The kind of pointer decides, not the width of
the window. Tables and a `Toolbar` keep their sizes. Give a dense part of the page its own value to switch it off there:

```css
.editor-grid {
	--sak-touch-size: 0px;
}
```

### Filters over a list (0.29.0)

```svelte
<FilterBar {count} {chips} onremove={clearOne} onreset={clearAll} result="4 of 26" {labels}>
	{#snippet search()}<TextInput type="search" label="Name" bind:value={text} />{/snippet}
	{#snippet quick()}<Select label="Status" … />{/snippet}
	<Select label="Component" … />
	<DateRange
		label="Created"
		{from}
		{to}
		onchange={setDates}
		fromLabel="from"
		toLabel="to"
		orderError="…"
	/>
</FilterBar>
```

- It arranges and nothing else: the values and the address of the page are yours. A field works at once; "Show 4" only closes
  the sheet.
- Give `quick` one to three fields that nearly everybody uses. Without `children` the button is drawn on a phone only.
- The fields are in the page once, and stay there while they are folded away, so a form that is sent has them all.
- `DateRange` has days, `YYYY-MM-DD`, without a zone. It does not call `onchange` while the end is before the start, or while
  a year is still being typed. Work out `presets` in the reader's own time zone.

### Filters with three states, and filters as data (0.38.0)

```svelte
<FilterPanel
	id="filters"
	label="Filters"
	groups={[
		{
			id: 'state',
			label: 'State',
			controls: [
				{ kind: 'tri', name: 'status', label: 'Status', all: 'All', options, value: parseTriState(text, ids) },
				{ kind: 'flag', name: 'late', label: 'Late', count: 3, on: late }
			]
		}
	]}
	onchange={(name, text) => setParameter(name, text)}
	triLabels={(all) => ({ all, except: 'All except {list}', … })}
/>
```

- In `TriStateFilter` a row is shown unless its value is excluded. The first Include excludes all others ("only this").
- The state is one short text, `open,~waiting` or `!closed`: `parseTriState` and `serializeTriState` from
  `@aibulat/svelte-admin-kit/filters`. `passesTriState` is the same rule for the rows, in the browser and on a server.
- Nothing is kept inside, so the address of the page can be the state. `null` in `onchange` means: not set.
- `matches` decides what the search finds, for names with their own rules of writing.

### Chosen rows (0.28.0)

```svelte
<SelectionBar
	count={chosen.size}
	countLabel={(n) => `Chosen: ${n}`}
	label="Actions with the chosen rows"
	more={[{ key: 'archive', label: 'Archive' }]}
	moreLabel="More"
	onmore={run}
	clearLabel="Clear the choice"
	onclear={() => chosen.clear()}
>
	{#snippet idle()}<!-- search and filters -->{/snippet}
	<Button size="sm" variant="primary" onclick={edit}>Edit</Button>
</SelectionBar>
```

- Leave it mounted with `count={0}`: then the number is read by a screen reader when it changes.
- `idle` keeps its height while the bar covers it, so the rows do not move. On a phone `idle` stays, and the bar is at the
  bottom; the page gets the same space under its content.
- `more` are buttons while there is room, and a menu otherwise. The `children` are never in the menu: one or two.
- `--sak-selection-top` is where it sticks, below a header of your own.

### A panel at the side (0.28.0)

```svelte
<div style="display: flex; gap: 1rem">
	<SidePanel
		bind:this={panel}
		title="Folders"
		bind:width
		onresize={store}
		bind:collapsed
		bind:drawerOpen
		drawerBelow="64rem"
		hideLabel="Hide the folders"
		closeLabel="Close"
		resizeLabel="Width of the panel"
	>
		<Tree onchoose={() => (drawerOpen = false)} />
	</SidePanel>
	<main>…</main>
</div>
```

- `panel.toggle()` shows or hides whichever form it has now: for your button and your shortcut.
- The style decides at first whether the panel is drawn, so it is right before the script starts. Show your "Show folders"
  button the same way: always below `drawerBelow`, and above it only while `collapsed`.
- What opens a menu inside the panel must be inside it too: in a drawer the page behind is not reachable.
- The edge is a `separator`: arrows change it by 16 px (48 with Shift), Home and End go to the limits, a double click gives
  `defaultWidth`. `--sak-side-top` and `--sak-side-height` place it below a header.

### A tree of folders (0.37.0)

```svelte
<FolderSidebar
	storageKey="files-tree"
	{folders}
	{items}
	currentItemId={id}
	folderHref={(id) => (id ? `/files?folder=${id}` : '/files')}
	menuFor={(target) => (target.kind === 'item' ? [] : [{ key: 'new', label: 'New folder' }])}
	onmenu={(key, target) => create(target)}
	canDrag={(target) => target.kind === 'item'}
	ondrop={(what, folderId) => move(what, folderId)}
	labels={{ tree: 'Folders', root: 'All files', shortcut: 'Ctrl+B', … }}
>
	<!-- the page -->
</FolderSidebar>
```

- It asks nobody and decides nothing. What a person may do comes from `menuFor`, `canDrag` and the `disabled` of
  `FolderPickerDialog`; your server must check it again.
- Every row is a link. With a router that needs a call for the Enter key pass `onopen`; for its attributes, `linkAttributes`.
- Dragging must not be the only way: put "Move to…" into the menu and open a `FolderPickerDialog`.
- With `mixed` folders and items stand together by `position`. Add `onplace={(what, { folderId, after }) => …}`, and a row can be
  dropped between two others or moved with Alt + ↑ / ↓; `after` is a row, or `null` for the first place. Put "Higher" and
  "Lower" into the menu too, with `stepPlace()`.
- With `labels.shortcut` Ctrl+B (Cmd+B on a Mac) shows and hides the tree, but not in a field or an editor.
- `icon`, `itemIcon` and `icons` work as in `Icon`: names, and the registry they come from.
- `@aibulat/svelte-admin-kit/folders` has the rules alone: `cleanFolderName`, `checkPlacement`, `buildFolderTree`, `folderPath`,
  `resolveFolderPath`, `descendantIds` and others. The limits, 8 levels and 80 characters, are arguments.

### Waiting (0.28.0)

- **`Skeleton`**: the first load of a list or a chart. `kind` is `text`, `table`, `cards` or `chart`; `height`
  is that of a row, a card or the chart. It appears after 300 ms.
- **`Spinner`**: an action that runs. Without motion the ring is replaced by the words of `label`.
- **A list that loads again** needs neither: keep the old rows, paler, and say that they are being refreshed.

### Panels tied to something (0.26.0)

`FloatingPanel` is a panel of any content beside something that is not its own button: a word of a text, a mark of a chart,
a cell. For a button with a panel use `Popover`.

```svelte
<FloatingPanel
	bind:open
	anchor={mark}
	ariaLabel="Footnote 3"
	width="24rem"
	sheetOnPhone
	closeLabel="Close"
>
	…
</FloatingPanel>
```

- `anchor` is an element (also one of an SVG), a point `{ x, y }`, or a function that gives a rectangle in the window. The
  function is asked again when the page scrolls; when it gives `null` the panel is hidden until there is a place again.
- `placement` is `below` (default), `above` or `over`, which covers the anchor as an editor covers its cell. The panel goes to
  the other side when only that has the room, and never leaves the window.
- `focus="panel"` moves the focus in, gives it back, and closes when a person tabs out. `focus="keep"` leaves it where it is.
- It closes on Escape and on a press outside, and when its anchor leaves the page. `closeOnMove` closes it instead of
  following the anchor. `persistent` leaves Escape and presses to the page: only the program closes it.
- `sheetOnPhone` shows the same content as a `Sheet` below 40rem. That is decided when it opens.
- Render it inside the component that opens it. In a modal dialog everything outside that dialog cannot be used.

### A button that says why (0.26.0)

`disabledReason` on `Button` disables it with a text: what the person has to do first. The button keeps the focus, runs
nothing and never sends its form. The text shows after 300 ms under the mouse, at once on focus and on a tap, and a screen
reader says it. An empty text is no reason. The items of `Toolbar`, `Menu` and `ContextMenu` take it too.

```svelte
<Button variant="primary" disabledReason={file ? '' : 'Choose a file first'} onclick={send}>
	Import
</Button>
```

`disabled` stays for a short state such as "saving".

### The auth layer

`Stepper` and `PasswordPolicy` take `variant="auth"`, which switches them onto the
`--sak-auth-*` family instead of the ordinary app tokens. It exists for the common arrangement
where a sign-in or first-run console has a single dark treatment that does **not** flip with the
theme — the panel stays dark in light mode and only the card on top of it changes. That is one
surface with its own palette, so it gets its own tokens rather than being expressed as overrides
of the app ones, which would have to be undone again on every ordinary screen.

Seven tokens dress the panel (`--sak-auth-{line,chip-bg,dim,dot,on,accent,glow}`) and three
dress the card that sits on it and does flip (`--sak-auth-card-{line,muted,text}`). An app
without such a console never sets `variant="auth"` and never pays for them; `variant` defaults
to `app`.

### Banners, password reveal, the red link, rings, date fields (0.9.0)

- `Alert` takes an `actions` snippet (buttons at the end of the message, wrapping under it on a
  narrow screen) and `ondismiss` + `dismissLabel` (a ✕ on the first line). The alert never hides
  itself; the caller decides what dismissing means.
- `TextInput type="password" reveal revealLabel="…"` adds a show/hide toggle inside the box. It
  is one toggle with a constant name and `aria-pressed`; `hideLabel` is its tooltip while the
  password is shown. Pressing it leaves focus and the caret in the input. With `reveal`, `class`
  lands on the field's wrapper, so a width class still sizes the whole field.
- The red text link is `Button variant="link" tone="danger"` — colour stays one prop and fill
  another. Its ink is `--sak-link-danger-text/-hover`, falling back to the danger ink.
  `underline="always"` keeps the underline on without hover, for a delete link in a table row.
- Each Badge tone reads its own `--sak-badge-{tone}-ring` before the shared `--sak-badge-ring`,
  so one tone (typically a near-black neutral) can be ringed more quietly without targeting the
  kit's classes. `muted`'s ring defaults to its own edge.
- `date`, `time` and `datetime-local` fields keep the browser's picker icon (it is dimmed until
  the field is hovered or focused, and follows `color-scheme`).

### In-page tabs, sortable tables, the sidebar stepper, password progress (0.10.0)

- `TabNav mode="tabs"` is the in-page widget: `role="tablist"` of buttons, `bind:value`,
  `onselect`, one tab in the Tab order, ←/→ (wrapping, skipping disabled tabs), Home and End,
  automatic activation. The panels are yours: give each `id`, `role="tabpanel"` and
  `aria-labelledby` from `tabIds(idPrefix, key)`, with the strip's own `idPrefix`. The default
  `mode="links"` is unchanged and is still the right one when each tab is its own page.
- A strip that does not fit gets arrow buttons at its ends (0.19.0), in both modes.
- `DataTable`: a column with `sortable: true` gets a header button when the table has `onsort`;
  `sort: { key, dir }` puts `aria-sort` and an arrow on that column. The table never sorts rows
  itself. `header` (a snippet) replaces a column's label, for a select-all checkbox; such a
  column is never a sort button.
- `Stepper orientation="vertical"` is a column at every width, for a sidebar. The default still
  rotates below 48rem.
- `PasswordPolicy`: a rule's `progress: { current, total }` shows as `5/12`; `chips` adds a
  character-class row (`label`, `met`, `srLabel` for a glyph like `a-z`), named by `chipsLabel`;
  `stateLabel(ok)` gives every row and chip a spoken "met"/"not met".
- `ButtonGroup` options take an `icon` snippet (and `iconOnly`, which keeps the label as the
  name and tooltip); `Checkbox` takes `children` as a rich label; `Button appearance="toggle"` is
  an on/off pill drawn from `ariaPressed`, in the `--sak-selected-*` colours.

### Public classes: the input surface

`@aibulat/svelte-admin-kit/styles/input-surface.css` is the stylesheet behind `TextInput`,
`Textarea` and `Select`. Import it to give a control of your own (a dropdown trigger, a picker)
the same box, and use its classes, which are public and kept stable:

| Class               | What it is                                                                                               |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| `.sak-input`        | The box: border, radius, background, padding, the `md` height, focus, disabled and `aria-invalid` states |
| `.sak-input-select` | Adds the chevron and its room on the end side                                                            |
| `.sak-input-sm`     | The compact size (Button's `sm` height)                                                                  |
| `.sak-input-mono`   | The monospace data face                                                                                  |

`.sak-input` sets no width or margin: layout belongs to the call site.

### Breakpoints

There are two, and they are literals at every call site rather than custom properties — a
custom property cannot be read inside a `@media` condition, so `@media (max-width: var(--bp))`
parses and then matches nothing, forever, which is worse than a number.

- **40rem** — the phone breakpoint. `DataTable` swaps its rows for the `card` snippet's
  `RecordCard`s, and `ColumnListEditor` stacks.
- **48rem** — `Stepper` rotates to vertical (`orientation="vertical"` is vertical at every width).

`DataTable` renders **both** layouts into the DOM at all times and lets CSS choose. A
`matchMedia` listener picking one to mount shows the wrong layout for a frame after every
resize and orientation change, because it fires after the browser has already painted.

### Rich-text toolbar tones

The editor's toolbar is the one place the kit uses colour to tell controls apart rather than to
signal state: each button carries a fixed hue naming the kind of thing it makes, so a row of
twenty icons stays scannable. Seven tones — `--sak-rt-tone-{mark,heading,list,code,block,insert,history}`
— plus a `-dark` twin of each, which the toolbar swaps in as a set when the editor is in dark mode
(its surface is far darker than a normal card, and the light hues go muddy on it).

There is no separate "pressed" colour to theme: a toggled button tints its own background from
whichever tone is in force, so re-pointing the tone is all a consumer has to do.

## Local development (this monorepo)

This package needs to be built (`svelte-package`) before anything can resolve it, since its
`exports` map points at compiled `dist/` output rather than at `src/`:

```bash
pnpm --filter @aibulat/svelte-admin-kit build
```

Run this once after `pnpm install`. While developing against it from another project, run the
watcher instead:

```bash
pnpm --filter @aibulat/svelte-admin-kit dev   # svelte-package --watch
```

Without it, edits under `packages/svelte-admin-kit/src` silently have no effect on a consuming
app, because the `exports` map resolves into `dist/` and nothing rebuilds it.

The other scripts are the repo-standard ones:

```bash
pnpm --filter @aibulat/svelte-admin-kit typecheck   # svelte-check
pnpm --filter @aibulat/svelte-admin-kit test        # vitest run
pnpm --filter @aibulat/svelte-admin-kit lint        # prettier --check . && eslint .
```

## Roadmap

Not yet included, planned for later:

- **Nav** (desktop + mobile header navigation) — needs a generic `NavGroup`/`NavLink`
  prop-driven API in place of the app's hardcoded route/permission structure.
- **DB topology diagrams** (`@xyflow/svelte`-based) — flagged as a near-rewrite, not a
  straightforward lift, since the current implementation hardcodes MariaDB-specific
  semantics throughout.

### Deliberately out of scope

Not "not yet" — these were considered and declined, so that the question does not get
reopened by default:

- **A data grid.** `DataTable` is markup plus a header; it is not on a path toward sorting,
  virtualisation or column resizing. An app that needs those wants a grid library, and
  wrapping one here would make this package's dependency graph hostage to that vendor.
- **Charts.** A chart kit is a multi-week design problem (scales, axes, legends, responsive
  viewBox, a11y) whose output would compete with existing libraries. The reusable part of a
  hand-rolled chart is its scale helpers, which belong to the app.
- **CRUD screens.** The list/create/edit/delete screen looks like the biggest duplication in
  any admin app, and it is — but it is duplication of _data fetching and translation_, both of
  which this package is forbidden to contain. That abstraction belongs on the app side.
