# 005: New controls for `@aibulat/svelte-admin-kit`

**Status:** released as `0.18.0` (2026-12-23), which contains all four releases below; `0.15.0` to `0.17.0`
were never on npm. Still open: moving `siem-tracker` over, and the screen reader check.

## Goal

Add the controls that `siem-tracker`, the kit's main consumer, still builds by hand, and fix the
problems found in the existing ones.

## Why

Counted in `siem-tracker` at commit `bb10d52a`:

| Control | What the app has today |
|---|---|
| Popover | 9 components with their own click-outside handling, and different positioning |
| Menu | 4 hand-built `role="menu"` components |
| Combobox | `PersonPicker` (462 lines, imported by 19 files) and `LinkPicker` |
| DescriptionList | 55 files with a raw `<dl>`, in many different layouts |
| Pagination | At least 3 versions: `AptLogPager`, `IssuesManager`, `TableGrid` |
| CopyButton | 13 files that write to the clipboard themselves |
| Disclosure | `DisclosureCard`, imported by 15 files |
| CheckboxDropdown, FilterChips | Imported by 5 and 8 files |
| ProgressBar, Meter | At least 2 versions: `EpicProgressBar`, `UsageBar` |

## Releases, in order

| Release | Contents | Plan |
|---|---|---|
| `0.15.0` | Popover, Menu, ContextMenu, and the fixes that break nothing | [Floating](01-floating.md), [Fixes](04-fixes.md) A |
| `0.16.0` | Combobox, CheckboxDropdown | [Combobox](02-combobox.md) |
| `0.17.0` | DescriptionList, Pagination, CopyButton, Disclosure, ProgressBar, Meter, FilterChips | [Small controls](03-small-controls.md) |
| `0.18.0` | Breaking: required labels | [Fixes](04-fixes.md) B |

`0.16.0` needs the positioning code from `0.15.0`. `0.17.0` depends on neither and can move earlier.
The app asks for `^0.14.0`, which does not allow `0.15.0`, so it takes each release only when we choose.

## Rules for every control

1. **No translation and no app knowledge.** Every string is a prop, with no English default.
2. **Prefer existing tokens.** The app maps `--sak-*` tokens one by one, so a new unmapped token shows a
   light colour in dark mode. A token that is really needed goes in `theme.css` and the changelog.
3. **Logic apart from markup.** Positioning, filtering and page arithmetic go in plain `.ts` files.
4. **Right-to-left ready:** logical CSS properties only.
5. **Works in SSR:** no `window` or `document` outside effects and handlers.

## Done means, for each control

- [x] Pure functions tested in the `node` project, behaviour in the `dom` project
- [x] Checked in a real browser: light and dark, keyboard only, 320 px wide. jsdom has no layout and may
      lack the Popover API, so it cannot prove positioning or stacking. Chromium and Firefox; WebKit does
      not start on the machine used.
- [x] Exported from its barrel; README, docs site and `CHANGELOG.md` updated
- [x] Tried on one real screen of the app, from a packed tarball, **before** publishing
- [ ] `Combobox` and `Menu` listened to with a screen reader

## After each release: move the app over

This happens in the `siem-tracker` repository, on its own branch. Replace the app's version, then delete
it. A control is finished only when its hand-built copies are gone. App wrappers stay where they supply
translations or data.

## Checklist

- [x] Decisions below approved
- [x] All four built and tagged, and published together as `0.18.0`
- [ ] App moved over, for all four

The app side of all four is on `feat/kit-controls` in `siem-tracker`. `0.18.0` is on npm now, so what is
left is to raise the app's range from `^0.14.0` and merge that branch.

## Where the result differs from the plan

- **`MenuItem.heading`** was added: the database node menu has two headings.
- **`ConfirmDialog layout="alert"` needs `closeLabel` too.** The plan assumed it draws no ×, but it does.
- **`CheckboxDropdown` stays a `<details>`**, so it opens before JavaScript has loaded.
- **`ButtonGroup`** had a left/right rule that the plan missed; it is fixed with the others.
- **`Combobox`** also takes `selectedOption`, `variant` and `fieldClass`, which `PersonPicker` needed.
- **`Pagination`** shows 0–0 for a page past the end, and "previous" leads to the last page with rows.
- **Description lists:** the 17 regular ones in the app were moved. The rest have a layout of their own
  (tiles, bordered rows, a small term over a larger value) and stay as they are.

## Decisions (approved 2026-12-23)

| Question | Decision | Why |
|---|---|---|
| Positioning | Our own small function, no new dependency | `PersonPicker` already does this in about 20 lines |
| Popover API mode | `popover="manual"`, closing handled by us | Proven in `PersonPicker` inside modal dialogs. `auto` closes by itself, but can clash with the trigger's own click. |
| Combobox, first version | One value; fixed list or async search | Covers `PersonPicker`. Choosing several inline can follow; `MultiSelectDialog` covers long lists. |
| Required labels | Break once, in `0.18.0` | A missing translation becomes a type error instead of silent English |
| Minimum Svelte | Raise the peer range to `^5.20.0` in `0.15.0` | The kit already needs it ([fix 1](04-fixes.md)) |

## Out of scope

- **Switch, skeleton:** no use found in the app
- **Custom date picker:** the browser's own works through `TextInput`
- **Tree:** the app has three folder trees of 375 to 450 lines. Compare them first, in a separate plan.
- **Data grid and charts:** declined in the kit's README
- **Submenus** in Menu, until someone needs one
