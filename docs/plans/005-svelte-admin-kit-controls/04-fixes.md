# 4. Fixes to the existing controls

Paths are relative to `packages/svelte-admin-kit/src/lib/`. Write the failing test first where one is
possible.

## A. In `0.15.0`

| # | Problem | Fix |
|---|---|---|
| 1 | The peer range is `svelte ^5.0.0`, but 11 components use `$props.id()`. The compiler in 5.19.10 does not have it; 5.20.0 does. | Raise the range to `^5.20.0`. Build a small app on the lowest version to confirm it. |
| 2 | `DataTable`: `loading` does nothing visible once there are rows, and `aria-busy` is never set | Set `aria-busy` on the table and the card list, and dim the old rows without moving them |
| 3 | Physical left and right: `controls/inputSurface.css` (chevron and its padding), `controls/Field.svelte:108`, `overlay/MultiSelectDialog.svelte:307` | Logical properties. The chevron's `background-position` needs a `[dir='rtl']` rule. |
| 4 | 34 `class:` deprecation warnings | `class={[…]}`, supported since Svelte 5.16. No change to the rendered classes. |
| 5 | 4 `{@const}` deprecation warnings | **Leave for now.** Components ship as source, so the new syntax would raise the minimum Svelte version much further. |

`richtext/` also has physical left and right values. Handle them separately, since `content.css` styles
stored documents.

## B. In `0.18.0` (breaking)

These default to English, so a forgotten translation goes unnoticed. The README promises that every string
is a prop, and `Drawer` already requires its `closeLabel`.

| Component | Becomes required |
|---|---|
| `Dialog` | `closeLabel`, unless `showClose={false}` |
| `MultiSelectDialog` | `closeLabel` |
| `ConfirmDialog` | `confirmLabel`, `cancelLabel`, and `closeLabel` where a close button is drawn |

Remove the default values as well as making the types required. The app already wraps `Dialog` to supply
`closeLabel`, so the change there should be small; `svelte-check` will list every place. Check the desktop
app too, since it uses the kit directly.
