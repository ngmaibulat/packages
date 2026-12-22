# 001: Repair `@aibulat/auth`

**Status:** proposed, not started (2026-12-22)

## Goal

Ship an `auth` release that starts, exits, and reports failure honestly, with tests
that would have caught each of the bugs that got through.

## Why

- `0.0.9` and `0.0.10` on npm crash at startup on a bad knex import.
- `0.0.11`, published 2026-12-22, fixes the crash. It still hangs intermittently, and
  `auth check` exits 0 on a wrong password.
- The package has no tests.

## Files

1. [Findings](01-findings.md): what is wrong, and how it was confirmed
2. [Fixes](02-fixes.md): the code changes, in order
3. [Tests](03-tests.md): offline suite and database suite
4. [Release](04-release.md): docs, version, publishing
5. [Database layer](05-db-layer.md): why not Drizzle now, and when to revisit

## Checklist

- [ ] Fixes 1 to 8
- [ ] Offline tests, picked up by root `pnpm run test`
- [ ] Database tests, run by hand and in their own CI job
- [ ] README and docs site updated
- [ ] Released as `0.0.12`, and the installed package smoke-tested

## Out of scope

- Replacing knex (see file 5)
- Changing the table definition or migrating existing tables
- Passwords passed as arguments, which leak into shell history and `ps`. Worth a
  follow-up that reads them from a prompt or stdin.

## Decisions to confirm

| Question | Proposed |
|---|---|
| Exit codes | 0 yes/done, 1 no, 2 could not run |
| Passwords over 72 bytes | Reject when hashing; leave `check` alone so existing users still work |
| `delete` or `del` | Accept both, document `delete` |
| Version | `0.0.12`, with the exit code change called out in the README |
