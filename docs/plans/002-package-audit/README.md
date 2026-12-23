# 002: Fix the package audit findings

**Status:** released (2026-12-23). A [recheck](../004-plan-audit/README.md) the same day found a few
gaps, one of them serious: `run` could report a successful command as failed. They are fixed and
released too; plan 004 lists the versions.

All 19 packages were audited on 2026-12-22 with Node 26.13.1, against the code published that
day. Typecheck, lint and every offline test passed at the time, so none of this shows up in CI.

## Plans, in fix order

| # | Plan | Main reason |
|---|---|---|
| 1 | [indexeddb (Nexie)](01-indexeddb-nexie.md) | Deletes the wrong rows, loses writes, breaks upgrades |
| 2 | [sendeml](02-sendeml.md) | `hsenddir` can lose mail |
| 3 | [svelte-admin-kit](03-svelte-admin-kit.md) | Crash with Monaco 0.58, lost images, wrong numbers |
| 4 | [run](04-run.md) | Failed commands exit 0; crashes on any command containing `/` |
| 5 | [mk-swagger-ui](05-mk-swagger-ui.md) | `clean` deletes folders it did not create |
| 6 | [http](06-http.md) | Shows passwords, forwards API keys, destroys files |
| 7 | [auth](../001-auth-repair/README.md) | Wrong password exits 0; hangs (separate plan; released as `0.0.12`) |
| 8 | [installer and ctl-ufw](07-installer-ctl-ufw.md) | Wrong database password; firewall setup hangs |
| 9 | [naser, mark, isfile, json](08-naser-mark-isfile-json.md) | Unescaped HTML |
| 10 | [fs and watch-dir-count](09-fs-watch-dir-count.md) | Wrong dates, crashes, runaway loop |
| 11 | [create-tsreact](10-create-tsreact.md) | `api:gen` breaks clients; npm flow fails |
| 12 | [restclients and funtest](11-restclients-funtest.md) | Ignored options, wrong docs |
| any | [CI smoke checks](12-ci-smoke.md) | Would have caught many of these |

## Quick stopgaps

All three were done first and have since been replaced by the full fixes:

- **svelte-admin-kit:** limit the Monaco peer range to `^0.55.0` again
- **sendeml:** stop `hsenddir` moving a message whose send failed
- **indexeddb:** a README warning that Nexie has known data-loss bugs

## How to read the findings

| Mark | Meaning |
|---|---|
| **C** | Confirmed twice, or confirmed directly in the main audit |
| **A** | Reproduced once, by an audit agent |
| **R** | Found by reading the code; reproduce it before fixing |

Line numbers are as of commit `cbde76d`. Causes and fixes are proposals until a failing test
backs them up.

## Rules for every package

1. Write the failing test first, then the fix.
2. One package, one branch, one release. `pnpm bump patch <name>` also bumps dependents.
3. Pushing a changed package manifest to `main` publishes it, so push only when ready.
4. Keep root `pnpm run test` offline.
5. Changed exit codes or options go in the README and the docs site.

## Decisions (approved 2026-12-22)

| Question | Decision |
|---|---|
| CLI exit codes | 0 success, 1 the operation failed, 2 could not run. `run` passes through the command's own code. |
| Nexie while it is being fixed | Warn in the README; do not remove the entry |
| `mk-swagger-ui clean` | Delete only folders the tool marked as its own |
| `create-tsreact` with npm and bun | Say pnpm only, rather than support all three |

## Not covered by the audit

Real MySQL, ufw, SMTP and public API servers; macOS and Windows; Firefox and Safari; installing
and building scaffolded apps; collaboration mode in the editor.
