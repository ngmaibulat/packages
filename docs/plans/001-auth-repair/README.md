# 001: Repair `@aibulat/auth`

**Status:** released as `0.0.12` (2026-12-23)

## Goal

Ship an `auth` release that starts, exits, and reports failure honestly, with tests
that would have caught each of the bugs that got through.

## Why

- `0.0.9` and `0.0.10` on npm crash at startup on a bad knex import.
- `0.0.11`, published 2026-12-22, fixes the crash. It still hangs intermittently, and
  `auth check` exits 0 on a wrong password.
- The package had no tests.

## Files

1. [Findings](01-findings.md): what is wrong, and how it was confirmed
2. [Fixes](02-fixes.md): the code changes, in order
3. [Tests](03-tests.md): offline suite and database suite
4. [Release](04-release.md): docs, version, publishing
5. [Database layer](05-db-layer.md): why not Drizzle now, and when to revisit

## Checklist

- [x] Fixes 1 to 8
- [x] Offline tests, picked up by root `pnpm run test`
- [x] Database tests, run by hand on MariaDB 12.3 and MySQL 8.4
- [x] The `auth-db` CI job seen passing, on MariaDB 12.3 and MySQL 8.4 (commit `76e5fc8`)
- [x] README and docs site updated
- [x] Released as `0.0.12`
- [x] The installed `0.0.12` smoke-tested against MariaDB 12.3 (2026-12-23)
- [ ] `0.0.9` and `0.0.10` deprecated on npm ([command](04-release.md#after-publishing)), which only the owner can do

## Out of scope

- Replacing knex (see file 5)
- Changing the table definition or migrating existing tables
- Passwords passed as arguments, which leak into shell history and `ps`. Worth a
  follow-up that reads them from a prompt or stdin.
- TLS connections. MySQL 8's default `caching_sha2_password` login needs TLS (or a less safe
  key exchange), so such accounts cannot connect. Found while testing on MySQL; `0.0.11` has
  the same limit. Follow-up: [plan 003](../003-auth-tls/README.md).

## Decisions (approved 2026-12-22)

| Question | Decision |
|---|---|
| Exit codes | 0 yes/done, 1 no, 2 could not run |
| Passwords over 72 bytes | Reject when hashing; leave `check` alone so existing users still work |
| `delete` or `del` | Accept both, document `delete` |
| `AUTH_DB_DRIVER` | `mysql2` when unset; reject anything else |
| Version | `0.0.12`, with the exit code change called out in the README |
