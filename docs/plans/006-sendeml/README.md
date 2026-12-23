# 006: `@aibulat/sendeml`, bug fixes and features

**Status:** released as `0.4.0` (2026-12-23), which contains all five releases below. The versions between
`0.0.12` and `0.4.0` were never on npm. Three checks that need a person are still open.

## Goal

Fix what is broken in sending, then add the few wishlist items that suit a command-line sender.

## Why

- Bounces from a Haraka queue are never delivered, and a half-written queue file can be sent cut short.
- A password can go over the network unencrypted without any warning.
- `packages/sendeml/docs/todo.md` lists 34 wishes that amount to three products: a sender, a mail
  gateway and a phishing-sample generator. Only the first exists.

## Releases, in order

| Release | Contents | Plan |
|---|---|---|
| `0.0.13` | Bug fixes and clean-up | [Bug fixes](01-bug-fixes.md) |
| `0.1.0` | Standard input, several recipients, one connection per run, temporary and permanent failures | [Sending](02-sending.md) |
| `0.2.0` | Profiles, DKIM signing | [Profiles and DKIM](03-profiles-dkim.md) |
| `0.3.0` | Messages from a template, with JSON or SQLite as the data | [Templates](04-templates.md) |
| `0.4.0` | A test-message generator for exercising your own mail security controls | [Security test corpus](05-security-test-corpus.md) |

Each release works without the later ones, so we can stop after any of them.

## Rules

1. Write the failing test first, then the fix.
2. `pnpm run test` stays offline: every server in the tests runs on `127.0.0.1`.
3. Never move or drop a message unless the server accepted it, or the user asked for that.
4. New options and settings go in the README, `apps/docs/sendeml/index.md` and `example.env`.
5. Exit codes keep their meaning: 0 all accepted, 1 something was not, 2 nothing was tried.
6. Release only when asked. Pushing the bumped manifest to `main` publishes it.

## Decisions, all approved on 2026-12-23

| # | Question | Decision | Why |
|---|---|---|---|
| 1 | Is `sendeml` a sender or a gateway? | A sender | Haraka already does queues, routing and retries over days |
| 2 | Login set, remote server, `SMTP_TLS` not set | Require encryption. `SMTP_TLS=opportunistic` brings back today's behaviour. | Safe by default, but a setup that sends its password unencrypted today will stop with an error |
| 3 | The placeholder files | Delete them | They only print a word, and most belong to the gateway idea |
| 4 | Permanently refused messages | Stay in the queue unless `--failDest` is given | Moving them without being asked would hide mail |
| 5 | Who `0.4.0`'s test corpus is for | Only for testing mail controls on infrastructure you are authorised to test | It carries known-bad indicators; it must read as a test tool, not a delivery tool (see [plan 05](05-security-test-corpus.md)) |
| 6 | Does `--live-samples` belong in the published package? | Yes, with every safeguard in plan 05 | The lab needs it |

## Checklist

- [x] Decisions approved

Built and tagged; only `0.4.0` was published:

- [x] `0.0.13`
- [x] `0.1.0`
- [x] `0.2.0`
- [x] `0.3.0`
- [x] `0.4.0`

Needs a person, for lack of a real server, domain or lab here:

- [ ] A message sent through a real server on 465 and on 587
- [ ] `dkim=pass` in the headers of a real mailbox
- [ ] A lab gateway flags the EICAR and GTUBE messages

## The rest of the wishlist

| Item | Decision |
|---|---|
| AWS SES, SendGrid and similar APIs | Not needed: they accept SMTP. Documented in `0.0.13`, once encryption can be required. |
| Kafka, RabbitMQ, NATS, BullJS, SQS, SNS, REST, GraphQL, gRPC | Dropped. `send -f -` in `0.1.0` lets any of their own tools pass a message in. |
| Routing and relay settings | Dropped, see decision 1 |
| MX lookup, own DNS server | Later, if needed, and only for testing a server. Real direct delivery needs a queue. |
| Template with SQL | **Kept.** SQLite is a second data source for `gen` in `0.3.0`, next to JSON. |
| Logs to a SIEM, Logstash or a database | Dropped. The logs are JSON lines in files, which log shippers read. |
| S/MIME and other encryption | Later, when someone needs it: it means managing certificates and keys |
| PhishTank and Malshare samples | **Kept, as a security-testing feature in `0.4.0`.** It builds messages that carry known-bad indicators so you can check that your own mail filters, antivirus and SIEM catch them. Designed so it tests controls rather than defeating them: see [plan 05](05-security-test-corpus.md). |
| Email when CI jobs run | Dropped |
| winston, npm publishing, Markdown docs, GitHub Pages | Already done. VitePress took the place of Jekyll. |

From `docs/now.md`, bounces and connection errors are in `0.1.0`. YAML settings, watching a directory and
sending Markdown are not planned.
