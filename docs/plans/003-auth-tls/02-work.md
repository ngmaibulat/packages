# Work

One branch. Write each failing test before its fix.

## 1. Settings: `src/db.ts`

`readConfig()` reads the two new variables and adds `tls` to `DbConfig`. It throws `ConfigError`
(exit 2) when:

- `AUTH_DB_TLS` is not one of the three modes. A typo must never mean `off`.
- `AUTH_DB_TLS_CA` is set while the mode is `off` or unset, since the user clearly expected TLS
- the mode is `verify-ca` without `AUTH_DB_TLS_CA`
- the mode is `verify` and `net.isIP(host)` is true; say to use a host name or `verify-ca`
- the CA file cannot be read, or `new X509Certificate()` rejects it; name the path

A relative CA path is resolved from the working directory, like `.env`.

`connect()` turns the mode into `mysql2` options:

| Mode | `ssl` |
|---|---|
| `off` | not set |
| `verify` | `{ ca?, rejectUnauthorized: true, verifyIdentity: true }` |
| `verify-ca` | `{ ca, rejectUnauthorized: true, verifyIdentity: false }` |

## 2. Error messages: `src/errors.ts`

Keep the original message and add a hint for these codes:

| Code | Hint |
|---|---|
| `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` | This account needs TLS: set `AUTH_DB_TLS`. Replace the `mysql2` text, which names options `auth` does not have. |
| `HANDSHAKE_NO_SSL_SUPPORT` | The server has TLS turned off |
| `HANDSHAKE_SSL_ERROR` | Check `AUTH_DB_TLS_CA` and the host name |

## 3. `info`

Show the TLS mode and the CA path.

## Tests

**Offline (`test`)**

- Every rejected setting above, each exiting 2
- The `ssl` options for each mode, including `verifyIdentity: true` for `verify`
- With nothing set, no `ssl` option is passed

**Database (`test:db`)**

- Run the existing sequence with whatever `AUTH_DB_TLS` the environment gives
- When TLS is on, confirm the connection is encrypted with `SHOW STATUS LIKE 'Ssl_cipher'`

**TLS (`test:tls`, new)**

Starts its own containers, using certificates made with `openssl` in a temporary directory:

| Server | Mode | Expected |
|---|---|---|
| Stock MySQL 8.4, fresh | `off` | exit 2 with the TLS hint |
| Stock MySQL 8.4, its `ca.pem` | `verify-ca` | exit 0 |
| Stock MySQL 8.4, its `ca.pem` | `verify` | exit 2, name mismatch |
| MariaDB, certificate for `localhost` | `verify` | exit 0 |
| MariaDB, certificate for `db.example` | `verify` | exit 2 |
| MariaDB, unknown CA | `verify` | exit 2 |
| MariaDB with `--skip-ssl` | `verify` | exit 2, no fallback to plain |

Run the `off` case first (finding 4).

## CI

- In `auth-db`, start MySQL 8.4 without the native-password options, copy its `ca.pem` out of the
  container, and use `verify-ca`. Its readiness loop must use TLS too.
- Keep MariaDB on `off`, so plain connections stay covered.
- Run `test:tls` in the same job or its own.

## Docs

- `packages/auth/README.md` and `apps/docs/auth/index.md`: the two settings, which mode to choose,
  and how to get MySQL's `ca.pem`. Replace the advice to use `mysql_native_password`.
- `packages/auth/example.env`: both settings, commented out
- `CLAUDE.md`: `verifyIdentity` must stay on for `verify`, and IP addresses must stay refused
- Plan 001: point its TLS follow-up here

## Release

After `0.0.12` is out, and only when you ask: `pnpm bump patch auth`, then
`git push --follow-tags`. Existing setups keep working, because the default is `off`.

## Done when

- `auth` logs in to a stock MySQL 8.4 account
- Turning off `verifyIdentity` for `verify` fails a test
- Allowing an IP address with `verify` fails a test
- A misspelled `AUTH_DB_TLS` exits 2
