# @aibulat/svelte-admin-kit

Reusable **Svelte 5** admin-UI primitives — controls, layout, feedback, data display, overlays,
an icon registry, and two editors (Monaco and tiptap).

Written entirely in runes mode (`$props`, `$state`, `$derived`, `$bindable`). Every string a
component renders is a prop and every action is a callback, so the package carries no
translator and no data fetching.

```bash
pnpm add @aibulat/svelte-admin-kit svelte
```

`svelte` (`^5.20.0`) is a peer dependency. `monaco-editor` (`^0.58.0`) is an **optional** peer —
install it only if you use the `./editor` subpath.

## Subpaths

There is no barrel that pulls everything in. The root export deliberately re-exports only the
dependency-free subpaths, so a bare import never drags Monaco or tiptap into your bundle.

| Subpath | Contents |
| --- | --- |
| `.` | Re-exports `./icon`, `./controls`, `./layout`, `./feedback`, `./data`, `./overlay` |
| `./controls` | `Button`, `ButtonGroup`, `Field`, `TextInput`, `Textarea`, `Select`, `Combobox`, `Checkbox`, `CheckboxGroup`, `CheckboxDropdown`, `Radio`, `RadioGroup`, `ChipList`, `FileDropzone`, `ReorderControls`, `ColumnListEditor`, `TabNav`, `Card`, `CopyButton`, plus `copyText`, `formatBytes`, `fileMatchesAccept`, `toColumnDrafts`, `tabIds` |
| `./layout` | `PageHeader`, `Stepper`, `Disclosure` |
| `./feedback` | `Alert`, `EmptyState`, `PasswordPolicy`, `Toast`, `ProgressBar`, `Meter` |
| `./data` | `DataTable`, `Th`, `Td`, `Tr`, `RecordCard`, `Badge`, `Chip`, `ChipSummary`, `FilterChips`, `DescriptionList`, `DescriptionItem`, `Pagination`, `pageRange` |
| `./overlay` | `Popover`, `Menu`, `ContextMenu`, `Dialog`, `DialogBody`, `DialogPinned`, `DialogFooter`, `ConfirmDialog`, `Drawer`, `MultiSelectDialog`, `multiSelectDefaultFilter` |
| `./icon` | `Icon`, `defaultIcons` |
| `./editor` | `MarkdownEditor`, `MjmlSourceEditor`, `ensureMonacoConfigured`, `setMentionCandidates` — **needs `monaco-editor`** |
| `./editor/format-markdown-tables` | `formatMarkdownTables`, `buildMarkdownTable` — dependency-free GFM table pretty-printer |
| `./richtext-editor` | `RichTextEditor` (tiptap) |
| `./richtext` | `buildRichtextExtensions`, `RICHTEXT_NODE_TYPES`, `RICHTEXT_MARK_TYPES` — no Svelte, safe in Node |
| `./richtext/labels` | Overridable label catalogue for the rich-text editor |
| `./richtext/content.css` | Stylesheet for rendered rich-text content |
| `./styles/theme.css` | The `--sak-*` token sheet |
| `./styles/input-surface.css` | The box behind `TextInput`, `Textarea` and `Select`; its classes `.sak-input`, `.sak-input-select`, `.sak-input-sm`, `.sak-input-mono` are public |

```svelte
<script lang="ts">
    import { Button, TextInput } from '@aibulat/svelte-admin-kit/controls';
    import { PageHeader } from '@aibulat/svelte-admin-kit/layout';

    let name = $state('');
</script>

<PageHeader title="Settings" subtitle="Account preferences" />

<!-- TextInput wraps itself in a Field: label, help and error are props. -->
<TextInput label="Display name" bind:value={name} />

<Button variant="primary" onclick={save}>Save</Button>
```

## Popovers and menus

`Popover` is a button with a panel that stays open while it is used. `Menu` is a button with a list
of actions, and choosing one closes it. `ContextMenu` is that list at a point, for a right-click.

```svelte
<Menu
    label="Actions"
    items={[
        { key: 'rename', label: 'Rename' },
        { key: 'delete', label: 'Delete', tone: 'danger', separator: true },
    ]}
    onselect={(key) => run(key)}
/>
```

All three are drawn in the browser's top layer, above dialogs and outside any `overflow: hidden`.
Escape closes only the newest one.

## Choosing from a long list

`Combobox` is a field for one item, with a search box in its panel. Pass `items`, or a `search`
function when a server finds them.

```svelte
<Combobox
    label="Owner"
    name="owner"
    search={async (text, signal) => {
        const res = await fetch(`/api/people?q=${encodeURIComponent(text)}`, { signal });
        if (!res.ok) throw new Error(res.statusText);
        return res.json(); // [{ id, label, sublabel? }]
    }}
    bind:value={ownerId}
    selectedLabel={ownerName}
    searchLabel="Search"
    emptyLabel="No matches"
    loadingLabel="Searching…"
    errorLabel="Could not search"
/>
```

`CheckboxDropdown` folds a set of checkboxes behind a button that says what is chosen.

## Copying

`CopyButton` copies and says whether it worked. `copyText(text, html?)` does the same for a menu item;
call it from the click itself, because a browser refuses anything else. Both also work on plain
`http://`, where the browser's clipboard API does not exist.

```svelte
<CopyButton text={url} label="Copy" copiedLabel="Copied" errorLabel="Could not copy" />
```

## Rich-text editor content it cannot load

If `value` holds content that `RichTextEditor` has no extension for, it shows an error and stays
read-only, because an edit would save an empty document over it. Pass `onContentError` to be told:

```svelte
<RichTextEditor value={doc} onChange={save} ariaLabel="Description" onContentError={(error) => report(error)} />
```

`ariaLabel` names the text box for screen readers and defaults to `labels.editor`.

## Monaco and tiptap never co-load

That is the whole reason `./editor` and `./richtext-editor` are separate subpaths rather than
part of the root barrel. Keep them apart.

`./editor` is also **not SSR-safe**: its `monacoSetup` module imports `monaco-editor` at module
scope. Reach it only through a dynamic `import()` inside `onMount`, never at module scope in a
server-rendered route.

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

The Monaco bootstrap wires its web worker through Vite's `?worker` import suffix, so `./editor`
assumes a Vite-based build. On Webpack or Rollup you must configure Monaco's worker loading
yourself before importing anything from that subpath.

`./richtext`, by contrast, imports no Svelte at all — it exists so a **server** can render and
sanitise the editor's documents against the exact same schema the client wrote them with.

## Required global stylesheet

If you render stored rich-text content anywhere, import this **once at your app root**:

```ts
import '@aibulat/svelte-admin-kit/richtext/content.css';
```

Read-only content appears on pages that never load the editor bundle, so those styles cannot
ship with the editor.

## Theming

Every component ships finished-looking defaults with **zero required CSS import** — each
`--sak-*` token has a literal fallback baked into the rule that reads it. To customise, import
the token sheet once at your app root and override what you need:

```ts
import '@aibulat/svelte-admin-kit/styles/theme.css';
```

```css
:root {
    --sak-icon-size: 1.25rem;
    --sak-icon-stroke-width: 1.5;
}
```

In an app that already has design tokens, map rather than restate:

```css
:root {
    --sak-primary-bg: var(--btn-primary-bg);
    --sak-surface: var(--surface);
    --sak-focus-ring: var(--focus-ring);
}
```

Because each mapping is a `var()` reference, a dark theme that redefines `--surface` on the same
element updates every `--sak-*` that reads it — no second block needed. The `--sak-` prefix is
deliberate: it avoids colliding with unprefixed custom properties (`--border`, `--surface`) your
app may already define.

## Notable design decisions

- **`Alert.live` defaults to `false`.** An `alert`/`status` role on a message that is already on
  screen at load makes a screen reader announce every standing caveat before the user has done
  anything. Set it only where the message appears *in response* to an action.
- **`DataTable` is not a data grid.** It owns the scroll wrapper, the header row declared by
  `columns`, and the "no rows" row (whose `colspan` comes from `columns.length`, not a
  hand-typed number). Body rows stay with the caller through the `row` snippet. Pass `key`
  whenever rows can be reordered, filtered or removed — without it `{#each}` reconciles by index
  and strands per-row state on the wrong record.
- **`DialogBody`/`DialogFooter` are components, not snippets.** A dialog that submits needs one
  `<form>` wrapping both, and `DialogBody` takes `as="form"` to be that form.
- **`DialogPinned` goes first, directly in the form.** It keeps a dialog's first field in view while
  the rest scrolls; a sticky element leaves with its parent, so not inside a grid column.
- **The character counter lives in the label row.** `counter` on `TextInput`/`Textarea` (with
  `maxlength`) has its place reserved there, so it moves nothing when it appears.
- **`CheckboxGroup` and `RadioGroup` have no column count.** One option per row, always: a
  horizontal row of options is what they exist to prevent. Radios move with the browser's own
  arrow keys.
- **A removable chip must name its ×.** `Chip`'s `onremove` and `removeLabel` come together; the
  types refuse one without the other. `Alert`'s `ondismiss`/`dismissLabel` follow the same rule.
- **`TabNav` has two modes, because they are two widgets.** `links` (default) is a `<nav>` of
  pages with `aria-current`; `tabs` is a real `role="tablist"` for panels in the same document,
  with roving focus and arrow keys. `tabIds(prefix, key)` gives the tab and its panel matching ids.
- **`DataTable` sorts nothing.** A `sortable` column gets a header button, `aria-sort` and an arrow;
  `onsort(key)` hands the decision back, because the right order (nulls last, a status in
  lifecycle order) is the caller's to know.
- **The password reveal is one toggle.** A constant name plus `aria-pressed`, not a button whose
  label flips between "Show" and "Hide"; pressing it leaves focus and the caret in the field.
- **No i18n, no data fetching.** Both belong to the consuming app. A label that a component needs is
  required by its type, so a forgotten one fails `svelte-check` instead of showing English.

## Building it here

This package is the one member of the repo that does **not** build with tsdown — a Svelte
component library ships uncompiled `.svelte` source plus generated `.d.ts`, which is
`svelte-package`'s job.

```bash
pnpm --filter @aibulat/svelte-admin-kit build   # svelte-package && publint
pnpm --filter @aibulat/svelte-admin-kit dev     # svelte-package --watch
```

`exports` resolves into `dist/`, so nothing can consume the package until `build` has run once.
