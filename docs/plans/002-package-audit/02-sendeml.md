# 2. `@aibulat/sendeml`

**Status:** released as `sendeml@0.0.11` (2026-12-23). [Audit](../004-plan-audit/README.md).

Also fixed: `hsenddir` treated a message as fully sent when the server refused some of its recipients,
one unreadable queue file stopped the whole run, and `--max 0` sent everything.

Tested against a local fake SMTP server. Paths are relative to `packages/sendeml/src/`.

## Findings

| # | | Finding | Location |
|---|---|---|---|
| 1 | C | **`hsenddir` can lose mail.** It ignores the send result, prints "Sent", moves the message out of the queue and exits 0, even with the server down. | `actions/hsenddir.ts:33-39` |
| 2 | C | `hsenddir` does not check that `--moveDest` exists. Messages that do get sent then stay in the queue, and a re-run sends them again. | `actions/hsenddir.ts:10-16` |
| 3 | C | `send` exits 0 with no message when the server is down or rejects the recipient | `actions/send.ts:16` |
| 4 | C | `senddir` reports failures but always exits 0 | `actions/senddir.ts:60` |
| 5 | C | Messages that are not UTF-8 are corrupted: Latin-1 `café` arrived damaged | `smtp.ts:118` |
| 6 | R | Haraka messages go through the same conversion | `haraka/hqueue.ts:46-50` |
| 7 | C | `ping --subject "text"` fails: the option is declared without a value. `--text` is declared the same way. | `index.ts:27-28` |
| 8 | R | `--debug` is accepted but never used, and only exists on `ping` and `send` | `index.ts:29, 38` |
| 9 | R | The docs say every sending command takes `-s` and `-r`; `hsenddir` does not | `apps/docs/sendeml/index.md` |
| 10 | R | `hsenddir --moveto` is accepted but never used | `index.ts:57` |
| 11 | R | `parseEmlDir` calls `isDir()` without `await`, so the check never fails | `smtp.ts:156` |
| 12 | C | `--version` prints a hardcoded `0.0.5` | `index.ts:16` |

## Work, in order

1. **`hsenddir` (done):** check `--moveDest` first, move only after a successful send, print failures,
   and exit 1 if any failed. If a sent message cannot be moved, **stop**: carrying on risks
   duplicates on the next run.
2. **Exit codes:** `send` and `senddir` exit 1 on failure, with the reason on stderr.
3. **Raw bytes:** pass `Buffer`s from file to nodemailer, in both `sendEmlFile` and `readEml`.
   `hview` converts to text only for display.
4. **Options:** give `--subject` and `--text` values, connect `--debug` to nodemailer's logging on
   all sending commands, and remove `--moveto`.
5. Add the missing `await`, take the version from `package.json`, correct the docs.

`src/mailsend/smtp.ts` is an unused copy of `smtp.ts`. Leave the unfinished restructure alone, but
do not fix bugs in only one copy without noting it.

## Tests

Use a small in-process SMTP server on localhost that can accept, reject or drop connections:

- `hsenddir` with the server down: message still in the queue, exit 1
- `hsenddir` with a mix of accepted and rejected messages: only accepted ones move
- Missing `--moveDest`: nothing sent
- A Latin-1 and an 8-bit message arrive byte for byte
- Exit codes for `send`, `senddir` and `ping`
