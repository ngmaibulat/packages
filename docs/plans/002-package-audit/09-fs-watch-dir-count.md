# 9. `@aibulat/fs` and `@aibulat/watch-dir-count`

**Status:** released as `fs@0.0.12` and `watch-dir-count@0.0.10` (2026-12-23). [Audit](../004-plan-audit/README.md). The repeat interval is the new `EMAIL_REPEAT`
setting; without it an email is still sent on every check.

`watch-dir-count` depends on `fs`, so they are planned together.

## Findings: fs

Paths are relative to `packages/fs/src/`.

| # | | Finding | Location |
|---|---|---|---|
| 1 | C | `fs ls` shows wrong dates: December 22 appears as `11-02`. It uses the zero-based month and the weekday. | `bin/date.ts:3-4` |
| 2 | C | `fs ls` crashes if a file's group does not exist on the machine, which is common in containers | `dir.ts:104` |
| 3 | C | `fs hashes` crashes on an unreadable file or a link to a folder, losing all results | `bin/actions/hash.ts:55-58` |
| 4 | C | `fs hashes` hangs on a named pipe | same |
| 5 | C | `moveFile` returns `false` across disks; the docs promise a copy fallback. It also hides every error. | `ops.ts:4-11` |
| 6 | C | `--version` prints a hardcoded `0.0.2` | `bin/fs.ts:12` |

## Findings: watch-dir-count

Paths are relative to `packages/watch-dir-count/src/`.

| # | | Finding | Location |
|---|---|---|---|
| 7 | C | Stops completely if the watched folder is missing, even briefly | `lib.ts:66` |
| 8 | C | Stops completely if the email template cannot be read | `lib.ts:104` |
| 9 | C | An invalid `INTERVAL` loops without a pause: 4,052 checks in 5 seconds. Above the threshold, each would also send an email (R). | `lib.ts:18-27` |
| 10 | R | An invalid `THRESHOLD` means the alarm never fires | `lib.ts:29-32` |
| 11 | C | Email headers are HTML-escaped: `Ops <o@x.y>` becomes `Ops &lt;o@x.y&gt;` | `render.ts:56-68` |
| 12 | C | If the command cannot start, the email still reports exit code 0 | `lib.ts:92-104` |
| 13 | C | Without `log.cfg.json` it exits with a stack trace | `logger.ts:41` |
| 14 | R | It emails on every check while over the threshold | `lib.ts:71-115` |
| 15 | R | Without `EMAIL_TO`, reports go to `to@example.com` | `lib.ts:106` |

## Work: fs

1. Use `getMonth() + 1` and `getDate()`. `run`'s `logview` has the same month bug.
2. Show the numeric group ID when the name is unknown.
3. Hash regular files only. Show an error in that row and carry on, then exit 1 at the end.
4. On `EXDEV`, copy, then delete the original only once the copy is complete. Keep the
   `true`/`false` result for compatibility.
5. Take the version from `package.json`.

## Work: watch-dir-count

1. Check the settings at startup and exit 2 with a clear message if any are invalid.
2. Catch errors per check: log them, and keep watching. A missing folder is worth reporting in its own
   right.
3. Do not HTML-escape headers, and reject line breaks in them. Keep escaping in the body.
4. Report "could not start" instead of 0.
5. Use default logging when `log.cfg.json` is missing.
6. Skip email when `EMAIL_TO` is unset.
7. **Decide:** email once when the threshold is crossed, with an optional repeat interval? Proposed, but
   it changes behaviour, so make it a setting first.

## Tests

- `formatDate` with a fixed December date
- `hashes` on a folder containing a pipe, a folder link and an unreadable file
- `moveFile` with a simulated `EXDEV`
- `wdc`: folder disappears and returns, invalid settings, header contents, failed command. It has no
  tests today, so use a local fake SMTP server as in the `sendeml` plan.
