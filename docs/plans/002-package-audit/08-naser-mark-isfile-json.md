# 8. `naser`, `mark`, `isfile`, `json`

**Status:** released as `naser@0.0.11`, `mark@0.0.7`, `isfile@0.0.9` and `json@0.0.13` (2026-12-23). [Audit](../004-plan-audit/README.md).

Small packages. Only `naser` has an important problem.

## Findings

| # | | Package | Finding | Location |
|---|---|---|---|---|
| 1 | C | naser | **HTML in the input is not escaped**, so a `<script>` in a log runs when the page is opened | `packages/naser/src/lib.ts:6` |
| 2 | C | naser | Importing the package runs the CLI and exits, because `main` points at it while `types` describes the library | `packages/naser/package.json` |
| 3 | R | mark | Has the same `main` problem | `packages/mark/package.json` |
| 4 | C | mark | `--version` prints a hardcoded `0.0.1` | `packages/mark/src/index.ts:10` |
| 5 | C | mark | `mark file.md` is an error; only `mark -f file.md` works | `packages/mark/src/index.ts:17` |
| 6 | C | isfile | A path below a regular file (`a.md/x`) rejects with `ENOTDIR` instead of returning `false` | `packages/isfile/src/index.ts:7` |

`json` has no findings of its own, but no tests either.

## Work

1. **naser:** escape first, using Anser's `escapeForHtml`, then convert. Check that the escape codes
   survive.
2. **naser:** point `main` and `exports` at `lib.js`; the CLI stays in `bin`.
3. **mark:** take the version from `package.json` and accept an optional file argument. Export the
   render function, or drop `main` and `exports`.
4. **isfile:** treat `ENOTDIR` like `ENOENT`, and update the documented behaviour table.
5. **json:** add tests for a valid file, a missing file and malformed JSON.

## Release

- Escaping changes `naser`'s output. Say so in the README, for anyone who escapes it themselves.
- Bumping `isfile` also bumps `json`, `fs`, `mark`, `naser`, `sendeml` and `watch-dir-count`. Do it
  together with one of those releases.
