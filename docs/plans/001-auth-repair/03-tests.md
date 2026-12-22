# Tests

Two suites, both on `node:test`. Root `pnpm run test` must stay offline, so anything needing
a database gets its own script.

```json
"test": "node --import ./test/register.ts --test \"test/*.test.ts\"",
"test:db": "node --import ./test/register.ts --test \"test/db/*.test.ts\""
```

Copy `test/register.ts` from `packages/sendeml`: these sources import `./db.js`, and that
copy maps `.js` to `.ts`. Do not name the database script `test:live`, because the nightly
`live.yml` runs every script with that name and has no database.

## Offline: `test`

**Startup, in a child process**

- `auth ping` against a closed local port exits 2 and reports `ECONNREFUSED`. This is the test
  that catches finding A. `auth help` cannot, because after fix 2 it no longer loads knex.
- `auth help` exits 0 with no settings.
- `auth list` with no settings exits 2.
- Unknown command exits 2.

Run these in a temporary directory with the `AUTH_DB_*` variables controlled, so a
developer's own `.env` is never used. Give every child a timeout, so a hang is a failure.

**Commands, with an in-memory store**

- `check`: right password 0, wrong password 1, unknown user 1
- Every command stops when the precheck fails, and makes no further store calls
- `add`: success, duplicate, missing arguments
- `chpass` and `delete`: success and unknown user
- `info` output does not contain the password

**Passwords**

- 72 bytes accepted and 73 rejected, including a multi-byte case
- `bcrypt-compare` exits 0 on a match and 1 on a mismatch

## Database: `test:db`

Reads the usual `AUTH_DB_*` variables and fails clearly if they are missing. It must refuse to
run if a `users` table already exists, so it can never touch real data.

- The full sequence through the real CLI: `list` before `init`, `init`, `init` again, `add`,
  duplicate `add`, `check` right and wrong, `chpass`, `delete`
- `updated_at` moves after `chpass`
- `list` and `check` 10 times each with a timeout, as the regression test for the hang

```bash
podman run -d --rm --name auth-test-db -p 127.0.0.1:33999:3306 \
  -e MARIADB_ROOT_PASSWORD=rootpw -e MARIADB_DATABASE=userdb \
  -e MARIADB_USER=admin -e MARIADB_PASSWORD=pw docker.io/library/mariadb:12.3
```

## CI

- `ci.yml`'s `check` job picks up the offline suite with no changes.
- Add an `auth-db` job with a MariaDB service container that runs `test:db`. Adding a MySQL 8
  service too would cover the gap noted in the findings.
- In that job, also run the built `dist/auth.js ping`, so the bundled file is exercised.

## Done when

- Putting back `import { knex }` fails the offline suite
- Removing an `await` from a precheck fails a test
- Making a wrong password exit 0 fails a test
