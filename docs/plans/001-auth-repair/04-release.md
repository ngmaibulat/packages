# Release

## Current state

`main` was pushed on 2026-12-22 and `auth@0.0.11` is on npm. The startup crash is fixed for
users; every other finding in this plan is live there, including the hang and `check` exiting 0
on a wrong password.

`publish.yml` runs on any push to `main` that changes a package manifest, so push the `0.0.12`
bump only when the fixes and tests are in.

## Docs

Update `packages/auth/README.md` and `apps/docs/auth/index.md`:

- Exit code table, with a note that `check` used to exit 0 on failure
- `delete`, with `del` as an alias
- 72-byte limit
- MySQL/MariaDB only
- Which settings are required
- README: remove the stray colons after `auth add` and `auth check`, and show the arguments

Update `CLAUDE.md`, which says `auth` has no tests and counts it among the packages without a
`test` script. Keep its note about the knex default import.

## Steps

Only when you ask for the release:

1. `pnpm run build && pnpm run typecheck && pnpm run test`
2. `pnpm --filter @aibulat/auth run test:db` against a throwaway database
3. Commit, then `pnpm bump patch auth`. A dry run confirms `0.0.11 -> 0.0.12` with no other
   package affected.
4. `git push --follow-tags`
5. Watch the `publish` workflow

## After publishing

- In an empty directory, install `@aibulat/auth@0.0.12` and run `auth help`, then `auth ping`
  against a real database
- Deprecate the broken versions. This changes the public registry, so run it yourself:

  ```bash
  npm deprecate "@aibulat/auth@0.0.9 || 0.0.10" "Crashes at startup; use 0.0.12 or later"
  ```
