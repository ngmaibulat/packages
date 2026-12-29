# 008: `@aibulat/svelte-admin-kit`, repairs of the rich text editor

**Status:** decisions approved on 2026-12-29, 0.20.0 in work.

## Goal

A text looks the same while it is written and after it is saved, and no button or key damages it.

## Why

A check on 2026-12-29 drove kit 0.19.0 with real key presses in Chromium. Lists are stored correctly, but the editor shows no
markers, no numbers and no indent, because Tailwind's reset removes them and the kit never puts them back. The same check found
the other defects below. Tracker's card is FR-434 (this plan's 0.20.0) and FR-435 (0.21.0).

## Releases, in order

| Release | Contents | Plan |
|---|---|---|
| `0.20.0` | The look of the text, collapsible sections, checklists, list keys and buttons, the `/` menu, links | [Looks](01-looks.md), [Behaviour](02-behaviour.md) |
| `0.21.0` | Paste of lists from GitLab, Word and Markdown | [Paste](03-paste.md) |

`0.20.0` works without `0.21.0`. Tracker takes each version after it is on npm.

## Defects

| # | Defect | Severity | Plan |
|---|---|---|---|
| D1 | Lists in the editor have no markers and no indent | High | 01 |
| D2 | Headings in the editor look like normal text | High | 01 |
| D3 | The button that opens a collapsible section is 0 × 0 px, so its text cannot be reached | High | 01 |
| D4 | `/` opens the menu in a code block; Enter then replaces the code | High | 02 |
| D5 | A normal list inside a checklist has no markers, in the saved text too | Medium | 01 |
| D6 | A ticked task strikes out its open subtasks, in the saved text too | Medium | 01 |
| D7 | The checkboxes of a saved text can be ticked, and nothing is saved | Medium | 01 |
| D8 | Ctrl+A, then a list button: the list stays and gets an empty item at every press | Medium | 02 |
| D9 | Tab in the first item of a list, or in a code block, leaves the editor | Medium | 02 |
| D10 | The link `example.com` is stored without a scheme and opens a page of the app itself | Medium | 02 |
| D11 | The Link button and `/link` without a selection show nothing | Medium | 02 |
| D12 | The Quote or Callout button inside a quote or callout takes one paragraph or list item out, not the frame away | Medium | 02 |
| D13 | `/table` in the title of a section puts the table outside the section | Medium | 02 |
| D14 | `- [ ] ` does not make a task; `[ ] ` does | Low | 02 |
| D15 | Quote and Callout do nothing in a list | Low | 02 |
| D16 | Links in the editor are not underlined | Low | 01 |
| D17 | A pasted GitLab checklist loses its checkboxes | Low | 03 |
| D18 | A pasted Word list becomes paragraphs with "·" | Low | 03 |
| D19 | A pasted Markdown list becomes plain paragraphs | Low | 03 |

Not here: tools for rows and columns of a table (Tracker's FR-403), and a dialog in place of the browser's link prompt.

## Rules

1. Write the failing test first, then the fix.
2. **The schema does not change**: no new node, mark or attribute. Stored texts, their hashes and older readers stay valid.
3. The kit knows nothing of the app. What the app must exempt, it marks with an attribute (see 01, step 1).
4. A command is one transaction, so one Ctrl+Z undoes it. It must also work with Yjs (`collaboration`).
5. New words go into `RICHTEXT_LABEL_DEFAULTS`, the README and the CHANGELOG.
6. Release only when asked. Pushing the bumped manifest to `main` publishes it.

## Decisions, all approved on 2026-12-29

| # | Question | Decision | Why |
|---|---|---|---|
| 1 | Checkboxes of a saved text | Disabled in the kit's HTML. The app enables them for a reader who may edit the text, and saves the tick (Tracker's FR-436) | The kit knows neither rights nor storage. A box that looks alive and saves nothing is the defect |
| 2 | A section that was just inserted | Open. A loaded one is closed, as for a reader | Text that was turned into a section must not vanish. "Always open" would need a stored attribute |
| 3 | A link without a scheme | `https://`, also for links found while typing (today `http://`) | An internal site without HTTPS needs its `http://` typed |
| 4 | Tab in a list or code block | Stays in the text. Arrow keys lead out; elsewhere Tab leaves the editor as today | The usual behaviour of editors |
| 5 | Quote or Callout pressed in a list | Frames the whole list | An item must begin with a paragraph, so one item cannot be framed |
| 6 | Pasted plain text as a list | Only when **every** line belongs to a list. Ctrl+Shift+V always pastes plain text | A log or a config must never be changed |

## Checks before each release

- `pnpm --filter @aibulat/svelte-admin-kit run build`, then `typecheck`, `lint` and `test`.
- A throwaway page with Tailwind's reset, driven by Playwright in Chromium and Firefox: every row of the table above, light and dark,
  by toolbar, `/` menu and keyboard. Editor and saved text side by side in screenshots. The page is deleted before the commit.
- Safari cannot be started here. A person checks it, or it is named as not checked.
- The packed tarball in Tracker (`pnpm pack`, a temporary `file:` spec that is not committed) before the version is published.

## Checklist

- [x] Decisions approved
- [x] `0.20.0` built, checked in Tracker from the tarball: type check of Desktop and its tests of rich text and documents. A lab with documents and two editors follows with FR-434
- [ ] `0.20.0` published (asked first)
- [ ] `0.21.0` built, checked in Tracker from the tarball
- [ ] `0.21.0` published (asked first)
