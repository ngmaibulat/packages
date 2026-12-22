# Fixes

Keep knex. Steps 1 and 2 are the foundation; the rest are small.

## 1. Put the database behind a small interface

Add `src/store.ts` and move every query into it:

```ts
export interface UserStore {
    ping(): Promise<void>;
    hasSchema(): Promise<boolean>;
    createSchema(): Promise<void>;
    list(): Promise<Pick<User, "email" | "created_at">[]>;
    find(email: string): Promise<User | undefined>;
    create(email: string, hash: string): Promise<void>;
    setHash(email: string, hash: string): Promise<boolean>;
    remove(email: string): Promise<boolean>;
    close(): Promise<void>;
}
```

- The commands in `dbutils.ts` take a store as an argument, so tests can pass an in-memory one.
- Only `store.ts` and `db.ts` know about knex, so replacing it later stays contained.
- `setHash` updates only `hash` and `updated_at`. **Fixes H.**

## 2. Connect on demand, always close, always await

- `db.ts` exports functions that read the settings and connect, instead of doing both on
  import. `help` and unknown commands then need no settings. **Fixes I.**
- Every command awaits the precheck. **Fixes B and C.**
- `auth.ts` closes the store in a `finally` with `await store.close()`.
- Set `process.exitCode`; do not call `process.exit()` while a connection is open, as
  `init` does today.
- Change `import { User }` to `import type { User }` in `dbutils.ts`. Without it the sources
  do not run under Node's type stripping, so the tests could not load them.

## 3. Return meaningful exit codes

Each command returns its code. **Fixes D.**

| Code | Meaning | Examples |
|---|---|---|
| 0 | Yes, or done | password correct, user added, `ping` OK |
| 1 | No | wrong password, unknown user, duplicate user, hash mismatch, `init` when the table exists |
| 2 | Could not run | bad usage, unknown command, missing settings, database unreachable, no schema |

An empty `list` is 0. `bcrypt` and `bcrypt-compare` follow the same table, so their usage
errors move from 1 to 2. Failures go to stderr.

## 4. Accept `delete`

Handle `delete` and `del` alike, and correct the usage text. **Fixes E and K.**

## 5. Reject passwords over 72 bytes

Put one shared `hashPassword()` in `src/password.ts`, used by `add`, `chpass` and `bcrypt`.
It throws if `Buffer.byteLength(pass, "utf8") > 72`, which exits 2. Count bytes, not
characters. The installed `bcryptjs` has no `truncatesPassword()` helper. **Fixes F.**

`check` and `bcrypt-compare` stay as they are: rejecting there would lock out existing users
with long passwords.

## 6. Hide the password in `info`

Print `********` if it is set and `(not set)` if it is not. **Fixes G.**

## 7. Show the real error

Include `err.message` in failures, and report `ER_DUP_ENTRY` as "User already exists".
Never print the hash: knex puts the SQL in its error messages, so check whether the values
come with it, and prefer `sqlMessage` when it is present. **Fixes J.**

## 8. Say clearly that this is MySQL/MariaDB only

`AUTH_DB_DRIVER=pg` fails today because only `mysql2` is installed. Default the driver to
`mysql2` when unset, and reject other values with a clear message. This would break anyone
who installed another driver next to `auth` themselves; allow that instead if you know of
such a setup.
