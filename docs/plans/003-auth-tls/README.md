# 003: TLS connections in `@aibulat/auth`

**Status:** released as `0.0.13` (2026-12-23). The first publish run failed, probably because of a
[bug in `run`](../004-plan-audit/README.md#1-run-reports-success-as-failure), not in `auth`.

## Goal

Let `auth` connect over TLS, with the server's certificate always checked, and make MySQL 8
accounts work without changing how they log in.

## Why

- MySQL 8 accounts use `caching_sha2_password` by default, and `auth` cannot log in to them. The
  workaround, `mysql_native_password`, is off by default in MySQL 8.4 and removed in MySQL 9.
- Without TLS, everything `auth` sends to a remote database is readable on the network, password
  hashes included.

## Settings

| Variable | Values | Default |
|---|---|---|
| `AUTH_DB_TLS` | `off`, `verify`, `verify-ca` | `off` |
| `AUTH_DB_TLS_CA` | path to a PEM file | Node's own list of authorities |

| Mode | Certificate signed by a trusted CA | Host name matches | For |
|---|---|---|---|
| `off` | – | – | A local database; same as today |
| `verify` | checked | checked | Everything else |
| `verify-ca` | checked; `AUTH_DB_TLS_CA` required | **not** checked | IP addresses, and MySQL's own generated certificate |

There is no mode that encrypts without checking (see decisions).

## Files

1. [Findings](01-findings.md): how `mysql2`, MySQL and MariaDB behave, as tested
2. [Work](02-work.md): code, tests, CI, docs and release

## Checklist

- [x] Settings and validation
- [x] Clear error messages
- [x] Offline tests
- [x] TLS database tests on MySQL 8.4 and MariaDB 12.3
- [x] Seen passing on stock MySQL 8.4, without the native-password options: run locally on 2026-12-23,
      from the sources and against the built commands. CI is not used.
- [x] README, docs site and `CLAUDE.md`
- [x] Released as `0.0.13`

## Decisions (approved 2026-12-23)

| Question | Decision | Why |
|---|---|---|
| Default mode | `off` | Turning TLS on would break every current setup whose certificate is not trusted |
| An "encrypt but do not check" mode | Leave out | Over TLS, MySQL 8 is sent the password itself, so a fake server would receive it |
| `verify` with an IP address as host | Refuse, exit 2 | `mysql2` checks the wrong name in this case (finding 3) |
| Client certificates | Leave out until someone needs them | More settings and tests for a rare setup |
| Release | After `0.0.12`, on its own | `0.0.12` fixes `check` accepting wrong passwords and should not wait |

## Out of scope

- `allowPublicKeyRetrieval`, which works without TLS but has the same fake-server problem
- Unix socket connections
- Client certificates, minimum TLS version and cipher settings
