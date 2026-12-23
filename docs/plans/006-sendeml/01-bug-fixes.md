# 1. Bug fixes: `0.0.13`

Paths are relative to `packages/sendeml/src/`.

## Findings

**T** means reproduced on 2026-12-23 with the built `0.0.12` command or its nodemailer, against a local
server. **R** means found by reading the code; reproduce it first.

| # | | Finding | Location |
|---|---|---|---|
| 1 | T | **A half-written Haraka file can be sent cut short.** Haraka writes to `__tmp__.<name>` in the queue directory and renames it when complete. `hsenddir` sends such a file, says "Sent" and moves it away. | `actions/drain.ts`, `utils/dir.ts` |
| 2 | T | **Bounces are never delivered.** Haraka stores an empty sender as `user: ""`, `host: ""`. It becomes `@`, the server answers 501, and the message stays in the queue for good. | `haraka/hqueue.ts`, `getAddr` |
| 3 | T | **A password can be sent unencrypted.** If the server does not offer STARTTLS, nodemailer logs in anyway. Someone on the network can remove the offer. | `smtp.ts`, `getSmtpOptions` |
| 4 | T | Port 465 does not work, because `secure` is always `false`. It fails after 13 seconds with "Greeting never received". | same |
| 5 | T | `LOG_DIR` in `.env` is ignored. `logger.ts` reads it before `smtp.ts` loads `.env`. | `logger.ts`, `smtp.ts` |
| 6 | R | `LOG_LEVEL` and `LOG_CLI` in `.env` are ignored for the same reason | same |
| 7 | T | The docs say files are sent byte for byte, but a bare LF becomes CRLF. SMTP needs that; the docs are wrong. | `apps/docs/sendeml/index.md` |
| 8 | T | `@faker-js/faker` and `smtp-server` are installed for every user, but the published command imports neither | `package.json` |

## Work, in order

1. **Queue files (1):** `hsenddir` skips names that start with `__tmp__`. Leave `senddir` alone.
   Say in the docs that Haraka should be stopped while its queue is drained, or both may send a message.
2. **Empty sender (2):** `getAddr` returns `""` when there is no user. nodemailer sends that as
   `MAIL FROM:<>` (tested). A user without a host, such as `postmaster`, stays without the `@`.
   An empty *recipient* is an error for that file.
3. **Encryption (3, 4):** the new setting `SMTP_TLS`:

   | Value | Meaning | nodemailer |
   |---|---|---|
   | `implicit` | Encrypted from the first byte | `secure: true` |
   | `starttls` | STARTTLS, or fail before logging in | `requireTLS: true` |
   | `opportunistic` | STARTTLS if offered, as today | neither |

   When it is not set, the first match decides:

   1. Port 465: `implicit`
   2. `SMTP_USER` is set and the host is not `localhost`, `127.0.0.1` or `::1`: `starttls` (decision 2)
   3. Otherwise: `opportunistic`

   Any other value exits 2. If STARTTLS is missing, the message names `SMTP_TLS`. Certificates are always
   checked; for a private CA, document Node's own `NODE_EXTRA_CA_CERTS`.
4. **Settings (5, 6):** a new `env.ts` loads `.env`, and `logger.ts` and `smtp.ts` both import it first.
   Say in the release notes that logs may now appear in the directory `.env` names.
5. **Docs (7):** correct the claim, and add a section on SES and SendGrid over SMTP. Take the host names and
   login rules from their current documentation.
6. **Dependencies (8):** move both to `devDependencies`. Then check whether `engines.node` can go back to
   `>=22.12`, which commander needs; 22.13 was for faker.
7. **Clean-up (decision 3), in its own commit:** delete `filter/`, `filterattach/`, `sign/`, `encrypt/`
   and the empty `server/deliver.smtp.ts`. Replace `docs/todo.md` and `docs/now.md` with a link to this
   plan. Update the "mid-restructure" notes in `CLAUDE.md` and the docs page. Leave `mailsend/` and the
   rest of `server/` alone.

## Tests

- A queue with a finished and a `__tmp__` file: one message sent, the other file untouched
- An empty sender arrives as `MAIL FROM:<>` and the file is moved
- For each row and default of `SMTP_TLS`: the options produced
- Login set, no STARTTLS offered: exit 1 and **no `AUTH` seen by the server**
- `implicit` and `starttls` deliver to a real TLS server; an untrusted certificate fails
- `.env` alone sets `LOG_DIR` and `LOG_LEVEL`. `test/helpers.ts` sets `LOG_DIR` itself, which hides this
  bug, so the helper needs a way to leave it out.

The test server in `test/helpers.ts` has no TLS or login. Use `smtp-server` for those cases, with a
long-lived certificate for `localhost` made for the tests; the one built into `smtp-server` has expired.

## Done when

- Each fix has a test that fails on `0.0.12`
- `typecheck`, `lint`, `test`, `smoke` and `smoke:packed` pass. `smoke:packed` proves step 6.
- A message was sent through a real server on 465 and on 587 (needs an account)
