# 007: `@aibulat/sendeml`, fix the review findings

**Status:** approved (2026-12-24), in progress on the branch `sendeml-review-fixes`.

## Goal

Fix all 13 findings of the review of `0.5.0`, and release them together as `0.6.0`.

## Why

The worst of them lose mail while the command prints `Sent` and exits 0.

## Findings

Every one was reproduced on commit `30dcf6c`, by the review or while writing this plan. Paths are relative to
`packages/sendeml/src/`.

| # | Finding | Location |
|---|---|---|
| 1 | `ann@x.com bob@y.com` (a forgotten comma) and `ann@@x.com` pass as one address. nodemailer drops it without saying so. | `template/compose.ts`, `parseEnvelope` |
| 2 | A queue file whose user is `john doe`, without quotes, goes to `doe@x.com`. **Less serious than the review said**, see below. | `haraka/hqueue.ts`, `getAddr` |
| 3 | Without `-r` or `--headerRcpt`, `send` and `senddir` send to `recipient@example.com` | `index.ts` |
| 4 | A queue file cut off after its envelope is sent as a blank mail and moved as sent | `actions/hsenddir.ts` |
| 5 | Two runs that share a move directory replace each other's files: 50 of 50 simultaneous moves lost one | `utils/dir.ts`, `moveInto` |
| 6 | With `--headerRcpt`, everyone can read `Resent-Bcc` | `message.ts`, `takeRecipients` |
| 7 | A server's answer can control the terminal. `--debug` has the same problem. | `smtp.ts`, `actions/ping.ts` |
| 8 | With `--max 2`, two files that always fail block the queue for good | `actions/drain.ts` |
| 9 | One entry that cannot be inspected, such as a link to itself, stops the whole directory. `ls` too. | `utils/dir.ts`, `smtp.ts` |
| 10 | A file or directory without permission exits 1 instead of 2 | `actions/drain.ts`, `actions/send.ts` |
| 11 | `gen` refuses a correct template if a list is empty in every row | `template/template.ts`, `checkUsed` |
| 12 | `gen` refuses `To: {{lookup m team}}` | `template/template.ts`, `renderAddresses` |
| 13 | The card and IBAN option of the PII sample does nothing. Not part of the published command. | `gen.ts` |

**About 2:** the review assumed that Haraka stores the user without its quotes. The current releases of its two
address libraries (`address-rfc2821` 2.2.1, `@haraka/email-address` 3.1.7) keep them, and such an address is
delivered correctly today. Only a file from some other source is affected. The fix is one line, so it stays in.

## Decisions (approved 2026-12-24)

| # | Question | Proposal | Why |
|---|---|---|---|
| A | No `-r` or `--headerRcpt` on `send` and `senddir` | Exit 2. **Breaking.** | A forgotten option must not look like success |
| B | No `-s` on `send` and `senddir` | Exit 2 as well. **Breaking.** | The same mistake: bounces would go to `sender@example.com` |
| C | `ping` without `-s` or `-r` | Keep the defaults | It sends one test message, not real mail |
| D | What `--max` counts | Messages the server accepted | Files that fail no longer block the rest. The price: a run may *try* more than `max`. |
| E | `--headerRcpt` on a message with `Resent-To`, `Resent-Cc` or `Resent-Bcc` | Send to those instead of `To`, `Cc` and `Bcc`, and remove both kinds of Bcc | They name who a re-sent message is for; today it goes to the original recipients again |

If E is too much, the smallest fix is to remove `Resent-Bcc` and nothing else, but then those people do not get
the message.

## Work, in order

One commit per step. Write the failing test first.

### 1. Mail that is lost or goes astray (1, 2, 3, 4, 6)

- **Addresses (1):** `parseEnvelope` allows spaces, commas and `@` before the last `@` only inside quotes.
  `"john doe"@x.com` and `postmaster` must still pass.
- **A second check (1):** after sending, a recipient that is in neither `accepted` nor `rejected` counts as refused:
  named on stderr, exit 1. Compare with the domain in lower case and as ASCII, or `ann@Ü.example` gives a
  false alarm.
- **nodemailer's envelope (2):** `deliver` passes `{ name: "", address }` instead of a string. nodemailer then
  adds missing quotes itself and leaves existing ones alone. Tried with spaces, commas, quotes, backslashes and
  `@`. The empty sender still arrives as `MAIL FROM:<>`.
- **Required options (3):** decisions A to C. Checked before the settings, so the message names the option.
- **Empty queue message (4):** throw `The message is empty`; the file then counts as unusable and stays.
  A message cut off later cannot be recognised.
- **Resent fields (6):** decision E.

### 2. The queue (5, 8, 9, 10)

- **Moving (5):** claim the name by creating an empty file with the `wx` flag, trying the next number on `EEXIST`,
  then rename over it. If the rename fails, remove the empty file. 0 of 300 simultaneous moves lost a file.
  Not `link` and `unlink`, as the review suggested: some disks have no hard links, and a crash between the two
  would leave the message in the queue to be sent again. Moving to another disk claims the name the same way.
- **`--max` (8):** decision D. Pass the whole list and stop when `count.sent` reaches `max`. `not tried` in the last
  line must stay for runs that were stopped, not for the files beyond `max`. `--max 0` still sends nothing.
- **Entries that cannot be inspected (9):** `lsDir` keeps them in the list. Reading one then fails with its reason,
  and it counts as unusable. `ls` prints the reason, shows the others and exits 1.
- **Exit codes (10):** catch errors around `findDirProblem`, the listing in `drainDir`, and `readFile` in
  `readMessage`, and exit 2. Leave the catch-all in `index.ts` at 1: after an unexpected error, something
  may have been sent.

### 3. The terminal (7)

- Every server answer and error printed by `sendEml`, `ping` and `drainFiles` goes through `printableLine`,
  with line breaks turned into spaces first, because an answer may have several lines.
- `--debug` gets its own logger, which escapes each line. Passwords must stay masked.
- The log files are JSON, which escapes these characters already. With `LOG_CLI`, check the console output too.

### 4. Templates and the sample (11, 12, 13)

- **Empty lists (11):** remember which block a field is used in. Skip the check for fields inside `{{#each items}}` or
  `{{#with x}}` when that value is empty in every row. A block whose own field is missing is still an error.
- **`lookup` (12):** `neutral` replaces each text with an object that prints as `x` but remembers the original, and
  the second rendering gets a `lookup` helper that uses the original as the key. Tried: the example works, and
  data that adds an address is still noticed.
- **Sample (13):** pass `pci` on, and start the added heading with a comma.

### 5. Documentation

README and `apps/docs/sendeml/index.md`: required options, what `--max` counts, `Resent-*`, and exit code 2 for
missing permissions. Say at the top that A and B are breaking. There is no `CHANGELOG.md` in this package.

## Tests

In a new `test/review3.test.ts`, with the servers in `test/helpers.ts`:

| # | Test |
|---|---|
| 1 | A missing comma and a double `@` are refused in `-r` and in `To`; the server sees no `RCPT` |
| 2 | Users with a space, a comma and quotes arrive as one correct `RCPT`; a bounce as `MAIL FROM:<>` |
| 3 | `send` and `senddir` without `-r`, and without `-s`, exit 2 and nothing connects; `ping` still works |
| 4 | An envelope without a message stays in the queue, exit 1 |
| 5 | Many simultaneous moves of the same name keep every file; a failed move leaves no empty file |
| 6 | `Resent-Bcc` is not in the message, and its address gets it |
| 7 | An answer with escape sequences, on several lines: no raw control character in either output, with and without `--debug` |
| 8 | Two bad files and `--max 2`: the good ones behind them are sent, and no more than two |
| 9 | A link to itself next to a good message: the good one is sent, or listed by `ls` |
| 10 | No permission on the file, the directory and its parent: exit 2 (skipped for root) |
| 11 | Empty in all rows passes, also nested; a misspelt field in a list with items still fails |
| 12 | `lookup` works; a looked-up value with two addresses is still refused |
| 13 | The sample has six columns in the heading and in every row |

Existing tests that run `send` or `senddir` without `-r` or `-s` need the options added. The smoke cases for `send`
in `scripts/smoke.ts` need them too, or they would pass for the wrong reason.

## Done when

- [x] Decisions A to E approved
- [ ] Steps 1 to 5 done, each fix with a test that fails on `0.5.0`
- [ ] `build`, `typecheck`, `lint`, `test`, `smoke` and `smoke:packed` pass, run locally
- [ ] Released as `0.6.0` with `pnpm bump minor sendeml`, only when asked

## Out of scope

- `src/mailsend/` and `src/server/`, which no command uses
- The three checks of [plan 006](../006-sendeml/README.md) that need a real server, mailbox or lab
