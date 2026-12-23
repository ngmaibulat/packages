# `sendeml` wishlist: what is and is not in plan 006

Written 2026-12-23. Source: `packages/sendeml/docs/todo.md` and `docs/now.md`, against the releases in
[`docs/plans/006-sendeml`](docs/plans/006-sendeml/README.md) (`0.0.13`–`0.4.0`).

This file accounts for every wishlist item. The point is the sections on what is **not** scheduled.

## In plan (scheduled in a release)

| Feature | Release |
|---|---|
| Bug fixes: bounces, half-written queue files, TLS, `LOG_DIR` | `0.0.13` |
| Standard input (`send -f -`) — the answer to the queue/API wishes | `0.1.0` |
| Several recipients | `0.1.0` |
| One connection per run | `0.1.0` |
| Temporary vs permanent failures | `0.1.0` |
| Profiles in `~/.sendeml.json` | `0.2.0` |
| DKIM signing | `0.2.0` |
| Template + JSON | `0.3.0` |
| Template + SQLite | `0.3.0` |
| Security test corpus (EICAR, GTUBE, PhishTank, Malshare) | `0.4.0` |

## Explicitly dropped (reason recorded in the plan README)

| Feature | Why dropped |
|---|---|
| AWS SES, SendGrid as APIs | They accept SMTP; covered by config, documented in `0.0.13` |
| Kafka, RabbitMQ, NATS, BullJS, SQS, SNS | `send -f -` lets their own tools feed a message in |
| REST poll, GraphQL, gRPC | Same — stdin covers them |
| Routing / relay JSON configs | Gateway's job (Haraka), per decision 1 |
| Logs to SIEM / Logstash / database | Logs are already JSON-line files a shipper can read |
| Email when CI jobs run | Out of scope for a sender |

## Deferred — acknowledged in a plan but not scheduled

| Feature | Where |
|---|---|
| S/MIME and other encryption | README: "later, when someone needs it" |
| MX lookup, custom DNS server | README: "later, and only for testing a server" |
| Soft bounce / hard bounce / connection-error handling (`now.md`) | Partly in `0.1.0` (temporary vs permanent, stop on an unusable server). Full bounce *messages* and retry-over-days are left to Haraka. |

## Not addressed in any plan at all

Mostly packaging/deployment, which is not the package's own job.

| Feature | Note |
|---|---|
| YAML config | Not planned (profiles use JSON in `0.2.0` instead) |
| Watch a directory + send | Not planned — `@aibulat/watch-dir-count` already watches dirs |
| Send from a Markdown directory | Not planned |
| Docker image, Docker Hub | Deployment, not the package |
| Kubernetes, Helm, Kustomize, Google Cloud Run | Deployment |
| CircleCI | Repo already uses GitHub Actions |
| Markdown docs *as a content source* | The VitePress docs *site* is done; this item is unclear |
| Parallel: cluster module, `Promise.allSettled` | `0.1.0` deliberately uses one ordered connection per run; parallel sending is explicitly not planned |
| "winston logging: reply from dst server" | Effectively done — `sendEml` already logs the server's response |

## Already done (so no plan needed)

winston logging · npm publishing · basic docs · GitHub Pages. VitePress replaced the Jekyll / custom-domain
idea.

## Two decisions worth making

- **Deployment items** (Docker, k8s, Helm, CircleCI) are out of scope for the package itself. If wanted,
  they belong in a separate ops plan, not in `sendeml`'s releases.
- **Parallel sending** is ruled out in favour of ordered single-connection delivery. Reconsider only if
  throughput matters, as an option.
