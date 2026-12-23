# 3. Small controls (`0.17.0`)

Independent of each other and of the other plans. In this order:

| Control | Where | Main props |
|---|---|---|
| DescriptionList | `data` | `items` or `children`, `layout`, `columns`, `size` |
| Pagination | `data` | `page`, `pageSize`, `total`, `href` or `onpage`, labels |
| CopyButton | `controls` | `text`, `html`, `label`, `copiedLabel`, `errorLabel` |
| Disclosure | `layout` | `title`, `hint`, `open`, `ontoggle` |
| ProgressBar, Meter | `feedback` | `value`, `max`, `label`, `tone` |
| FilterChips | `data` | `chips`, `onremove`, `onreset`, labels |

## DescriptionList

- A real `<dl>`. `items` is `{ key, term, value }`; `children` with a `DescriptionItem` covers rich values.
- `layout`: `inline` (term beside value) or `stacked`. `inline` becomes stacked below 40rem.
- Empty values are the caller's choice: no built-in dash.
- Before fixing the props, sort the app's 55 uses by layout and cover the common ones, not all of them.

## Pagination

- Shows a range ("1–50 of 312") from `rangeLabel(from, to, total)`, plus previous and next
- `href(page)` renders links, `onpage(page)` renders buttons; the types allow exactly one of them
- A named `<nav>`. At either end the control is disabled, not removed, so nothing moves.
- `pageRange(page, pageSize, total)` is pure and exported. It handles zero rows and a page past the end.
- No numbered page links and no page-size select in the first version; `TableGrid` keeps its own select.

## CopyButton

- Uses the clipboard API, and falls back to `execCommand('copy')` on plain `http://`, where the API does not
  exist. `CopyContentButton` in the app has both, and can also copy HTML together with plain text.
- Says "copied" for 2 seconds in a live region that is always in the page
- Reports failure. Most copy buttons should not fail silently.
- `text` may be a function, for text that is expensive to build
- The helper `copyText()` is exported for menus

## Disclosure

- A native `<details>`, so browser search can find folded text and it works without JavaScript
- Used inside `Card` for the app's `DisclosureCard` look, rather than a new option on `Card`

## ProgressBar and Meter

- Two components, because the roles differ: `progressbar` is work moving towards done, `meter` is a level
  such as disk use
- `ProgressBar` without a `value` is indeterminate, and stays still under `prefers-reduced-motion`
- The caller picks the `tone`; thresholds are app knowledge
- Check that the existing `--sak-success-bg`, `--sak-warning-bg` and `--sak-danger-*` tokens are clear on
  both themes before adding any

## FilterChips

- The existing `Chip` in a row, with a reset link and a "no filters" text
- After a chip is removed, focus moves to the next chip or the reset link instead of being lost

## In the app

Replace `AptLogPager`, the pager in `IssuesManager`, `CopyContentButton`'s copying code, `DisclosureCard`,
`EpicProgressBar`'s bar, `UsageBar` and `FilterChips`. Move the 55 `<dl>` files in batches by area, and
leave unusual ones alone.
