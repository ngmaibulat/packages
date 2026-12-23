# 004: Audit of plans 001 to 003

**Status:** audit done (2026-12-23) at commit `304280a`. All fixes below are done, tested and
released (2026-12-23). Only the docs site still has to be deployed (see the checklist).

## Result

Every item in the three plans was checked again: by reading the code, and where possible by
repeating the original failure against the built commands.

| Plan | Result |
|---|---|
| [001](../001-auth-repair/README.md) | Complete |
| [002](../002-package-audit/README.md) | All numbered findings have a fix; 4 of those fixes were incomplete (below), and some tests were missing |
| [003](../003-auth-tls/README.md) | Code complete; `auth@0.0.13` was not on npm at the time, released since |

Build, typecheck, lint, tests and smoke checks passed. `auth` also passed its database suite on
MariaDB 12.3 and stock MySQL 8.4 over TLS, and its TLS suite.

The sections below describe what the audit found at that commit. "Fixed" says what was done since.

## Incomplete fixes

### 1. `run` reports success as failure

**Serious, and live in `run@0.3.0`; fixed in `run@0.3.1`.** Plan [04](../002-package-audit/04-run.md), finding 1.

A command that succeeds is sometimes reported as exit code 129. With input that is not a terminal, as in
cron or CI, `run echo hi` did this in 23 of 400 runs on two CPUs.

- **Cause:** with redirected input, only the command's stdout and stderr hold the terminal open. `echo`
  closes both just before it exits. `run` then closes its side, and the kernel sends SIGHUP to a command
  that has already finished.
- **Fixed:** in `src/stdin.ts`, `redirected()` ends the script with `exec "$@" 9>&1`, so the command keeps
  one more handle open. 0 of 400 runs failed. The command inherits an extra file descriptor.
- **Effect on releases:** two `run` tests failed this way when the CPU was busy. That is the likely, but
  unconfirmed, reason the `auth@0.0.13` publish run failed: its log needs a GitHub login.

### 2. The others

| Plan | Gap | Location |
|---|---|---|
| [07](../002-package-audit/07-installer-ctl-ufw.md), finding 6 | `i-ubuntu-mysql` checks for an existing MySQL only after `apt-get install` and starting the service, then says "Nothing was changed". Passwords and databases are safe. | `installer/src/ubuntu-mysql.ts:67-87` |
| [10](../002-package-audit/10-create-tsreact.md), step 3 | An API key can end up in the generated client: an `X-API-Key: {{apiKey}}` header is filled in from the environment file's plain `vars` | `create-tsreact/src/bruno/emit.ts:164` |
| [10](../002-package-audit/10-create-tsreact.md), finding 10 | The service worker can still serve old code after a deploy if the host sends a long `max-age`, because `cache.addAll` reads the browser's HTTP cache | `create-tsreact/src/genSwTs.ts` |

**Fixed:**

- `i-ubuntu-mysql` looks for a server and its users first, and only then installs. Checked in an Ubuntu 24.04
  container: new machine, already set up, files present, and a failure partway followed by a second run.
- No header that comes from a variable, or whose name suggests a secret, is written to the client. A comment
  names the ones left out. The app's own copy of the collection still holds the values of plain variables;
  the docs now say so.
- The service worker asks the server. Checked in Chromium with `max-age=3600`: a deploy is picked up.

## Missing tests

The behaviour was checked by hand and is correct. **Added**, all of them.

- **indexeddb:** the `ForeignAwaitError` test also passes on the old code; it should await
  `Promise.resolve()`. The transaction findings (2, 7) are not tested on a lazily opened database.
- **sendeml:** no test for a dropped connection, or for `--debug` on commands other than `ping`
- **installer:** no test for the "already set up" and "files already here" stops
- **run:** the README examples are not run by any test
- **restclients:** nothing fails if the corrected `Geo` and user types are changed back
- **watch-dir-count:** no test for a folder that disappears while being watched

## New bugs, outside the plans

Reproduced once by the audit unless marked **R** (read only). **All fixed**, with tests that fail on the old
code where the bug can be reproduced.

| Package | Bug |
|---|---|
| run | Each run adds a `stdout` error listener that is never removed and keeps that run's output in memory, so `run -r 0` grows without limit (`librun.ts:85`) |
| sendeml | `--moveDest` on another disk: the message is sent, the move fails, and the next run sends it again. The same happens if it equals `--dir`. |
| sendeml | Moving a message replaces a file of the same name without warning |
| svelte-admin-kit | Undo after an image upload brings back the dead `blob:` link, which is then saved |
| mk-swagger-ui | `types` crashes on `required: true` (new in 1.1.0) and on some other malformed schemas |
| indexeddb | `hook('reading').unsubscribe(fn)` breaks the table; `bulkUpdate` rejects when a change repeats the same key |
| installer | **R:** a failure partway through the SQL blocks a second run |
| create-tsreact | Query values that are already encoded are encoded twice when sampling |
| http | Closing the terminal during `-o` leaves a `.part` file |

Small: `run`'s `output` command uses exit codes 1 and 2 the wrong way round; `sendeml` ignores an invalid
`SMTP_PORT`; a `log.cfg.json` containing `null` crashes `wdc`.

Behaviour that changed with these fixes:

- `output` exits 2 for wrong use and 1 if there is nothing to show.
- `sendeml ls` exits 2 for a missing directory. The commands that send exit 2 for an invalid `SMTP_PORT` or if
  `--moveDest` is `--dir`. A moved message whose name is taken gets a number.
- `sendeml` goes on without log files if it cannot create them.
- `mk-swagger-ui --serve` checks the port before it builds.
- `create-tsreact` clients lose headers that came from variables when they are generated again.

Left as they are: `restclients`' `getPage()` drops only the well-known credential headers when it follows a link
to another host, and `fs.moveFile` can leave part of a folder behind if deleting it fails after a move to
another disk.

## Not checked

- `ctl-ufw` with a real firewall over real SSH, and `i-ubuntu-vim` on a real machine
- Nexie in real browsers, which plan 01 says was done

Checked later, after the release on 2026-12-23, and passing: `test:live` of `create-tsreact` (installs and
builds scaffolded apps), `restclients` and `funtest`.

## Checklist

- [x] Fix `run`
- [x] Release the changed packages: `run@0.3.1` first, then `create-tsreact@0.0.35`, `http@0.2.1`,
      `indexeddb@0.2.1`, `installer@0.0.22`, `mk-swagger-ui@1.1.1`, `sendeml@0.0.12`,
      `svelte-admin-kit@0.14.1` and `watch-dir-count@0.0.11`
- [x] Publish `auth@0.0.13` and push its tag. It went out in the same job as `run@0.3.1`.
- [x] Check the published packages: all 19 installed from npm pass the smoke checks, and `run@0.3.1`
      returned 0 in 400 of 400 runs on two CPUs
- [x] Run locally what `ci.yml` would run, instead of starting it (decided 2026-12-23): `auth` on stock
      MySQL 8.4 and MariaDB 12.3, its TLS suite and `http` against the built commands, `restclients` on
      Node 20, `indexeddb-impl` on Bun
- [x] Fix the other three incomplete items
- [x] Add the missing tests
- [x] Fix the new bugs
- [ ] Start `deploy-docs.yml` by hand to publish the corrected docs. The package READMEs went to npm
      with the releases above, except those of `fs` and `restclients`, which follow with their next release.
