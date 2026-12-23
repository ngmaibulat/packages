# 1. Popover, Menu and ContextMenu (`0.15.0`)

All in `src/lib/overlay/`.

## Step 1: shared base

**`position.ts`**, pure and exported only inside the kit:

`placePanel(anchor, panel, viewport, { align, gap, margin })` returns `{ top, left, maxHeight }`.

- Opens below; flips above when there is no room below and more room above
- Aligned to the anchor's `start` or `end`, and mirrored in right-to-left pages
- Always at least 8 px inside the viewport; `maxHeight` makes a tall panel scroll
- An anchor of zero size is a point, which is what a right-click needs

**`floating.svelte.ts`**, the behaviour every floating panel shares:

- Shows the panel in the top layer with `popover="manual"`, so neither `overflow: hidden` nor a modal
  dialog covers it. Without the Popover API it falls back to `position: fixed`.
- Closes on a press outside, and on Escape
- Escape closes **only the top panel**, not the dialog around it
- Follows the anchor on scroll and resize, or closes (Menu)
- Returns focus to the trigger on Escape and on choosing, but not on a press elsewhere

## Step 2: Popover

A button with a panel of any content. Starting point: the app's `ui/Popover.svelte`.

| Prop | Notes |
|---|---|
| `open` | Bindable |
| `label`, `ariaLabel` | Text on the button; fuller name when needed |
| `trigger` | Snippet for the button's content |
| `variant`, `size` | Passed to the kit's `Button` |
| `align`, `width` | `start` or `end`; any CSS length |
| `onclose`, `children` | |

- The button has `aria-expanded` and `aria-controls`. The panel is a named `role="group"`, not a dialog:
  the page behind stays usable.
- Focus stays on the button when it opens. Tabbing out of the panel closes it.

## Step 3: Menu and ContextMenu

A list of actions; choosing one closes it. Both draw the same internal `MenuList.svelte`.

```ts
type MenuItem = {
	key: string;
	label: string;
	icon?: Snippet;
	tone?: 'default' | 'danger';
	disabled?: boolean;
	hint?: string;       // why it is disabled
	checked?: boolean;   // current view, current sort
	separator?: boolean; // line above
	href?: string;       // a link instead of an action
};
```

- `Menu`: `label`, `items`, `onselect(key)`, `trigger`, `align`, `variant`, `size`
- `ContextMenu`: `label`, `items`, `x`, `y`, `onselect(key)`, `onclose(chosen)`. The caller opens it on
  right-click, Shift+F10 or the menu key.

**Keyboard:** ↑ and ↓ wrap around, Home and End, typing jumps to a label, Enter and Space choose, Escape
closes, Tab closes and moves on. On the trigger, ↓ opens at the first item and ↑ at the last.

**Disabled items** can be focused (`aria-disabled`), so that a screen reader can reach `hint`. The app's
versions skip them.

**Focus after choosing:** return it to the trigger *before* calling `onselect`, so a dialog opened by the
action can take it.

## Tests

- `node`: placement below, flipped, at each edge, as a point, right-to-left, and a panel taller than the
  screen
- `dom`: opening and closing, every key above, focus return, `onselect` called once, unmounting while open
  leaves no listeners
- Browser: inside a `Dialog`, inside a scrolling `DataTable`, and Escape leaving the dialog open

## In the app

Replace `ui/Popover`, `TableMenu`, `ui/ContextMenu`, `DbNodeContextMenu` and the menu in `DesignViewer`.
Then look at `IconMenu` and `HeaderNav`, which hold navigation links and may be better left as they are.
