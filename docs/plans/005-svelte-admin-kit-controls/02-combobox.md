# 2. Combobox and CheckboxDropdown (`0.16.0`)

Needs the shared base from [plan 1](01-floating.md).

## Combobox

`src/lib/controls/Combobox.svelte`, with its logic in `combobox.ts`. A field for choosing **one** item
from a list too long to scan. `Select` stays the right control for short lists.

Starting point: `PersonPicker`. The vacation mark, the person matching and the translations stay in the
app, which passes them in through `filter`, `option` and the label props.

| Prop | Notes |
|---|---|
| `value` | Bindable id; `''` is nothing chosen |
| `items` | `{ id, label, sublabel?, disabled?, badge? }`, the shape `MultiSelectDialog` already uses |
| `search` | `(query, signal) => Promise<items>`, instead of `items` |
| `filter` | Defaults to the match `MultiSelectDialog` uses |
| `selectedLabel` | Shown when `value` is not in the list, such as a deactivated person |
| `noneLabel` | Adds a first row that clears the value |
| `option` | Snippet for a row's content |
| `cap`, `moreResults` | At most 100 rows drawn, as in `MultiSelectDialog` |
| `searchLabel`, `emptyLabel`, `loadingLabel`, `errorLabel` | Texts |
| `label`, `help`, `error`, `required`, `disabled`, `id`, `name`, `size`, `placeholder`, `onchange` | As in `Select` |

### Behaviour to keep from `PersonPicker`

- Typing on the closed field opens it with that letter
- After typing, the highlight goes to the first **match**, never to the "none" row, so Enter cannot
  clear the value by accident
- Enter in the search box never submits the form
- A value missing from the list is still shown, and is saved unchanged
- Focus comes back after a caller disables the field while saving

### New behaviour

- **Async search:** wait 200 ms after typing, cancel the previous request, and ignore late answers. A
  failure shows `errorLabel`; `LinkPicker` shows "no matches" today, which is wrong.
- **`required`:** a hidden input is not validated by the browser. Prove in a browser how an empty required
  field stops the form before settling the markup.

### Accessibility

A button opens a panel with `role="combobox"` on the search box, `role="listbox"` on the list and
`aria-activedescendant` for the highlight. The button's name includes both the label and the current value.
`aria-invalid` and `aria-describedby` come from `Field`. Check with a screen reader before release.

## CheckboxDropdown

`src/lib/controls/CheckboxDropdown.svelte`. A field-sized trigger that states the selection, with a
`CheckboxGroup` in the panel. Props: `label`, `summary`, `badge`, `children`, `open`.

The app's version uses `<details>` for two reasons to preserve or knowingly drop:

- It **stays open** when a tick submits a form and the page reloads its data
- It opens **without JavaScript**. A top-layer panel does not; keep `<details>` if the app still needs it.

## Tests

- `node`: filtering, cap, highlight after typing, value missing from the list
- `dom`: every key, form value, async answers arriving out of order, failure, unmount during a request
- Browser: inside a `Dialog`, near the bottom of the screen, 1,000 items

## In the app

Turn `PersonPicker` into a thin wrapper, keeping its props so its 19 importers do not change. Replace
`CheckboxDropdown`. `LinkPicker` can move only for its single-value use; the rest waits for multiple values.
