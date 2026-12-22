# Findings

Tested on 2026-12-22 with Node 26.13.1 and the built `0.0.11` bins, against throwaway
MariaDB 12.3 containers. MySQL itself was not tested.

Knex's queries all behaved correctly. Except for the import (A), these are bugs in our
own code.

| # | Severity | Finding | Location |
|---|---|---|---|
| A | Critical, fixed in `0.0.11` | `import { knex } from "knex"` throws at startup | `src/db.ts:1` |
| B | High | Commands print their result, then often never exit | `src/dbutils.ts:60, 77, 107, 150, 172` |
| C | High | The precheck never stops a command | same lines |
| D | High | Failures exit 0, including `check` with a wrong password | `src/dbutils.ts`, `src/bcrypt-compare.ts` |
| E | Medium | `auth delete` is documented but only `del` works | `src/auth.ts:43` |
| F | Medium | Passwords are silently cut at 72 bytes | `add`, `chpass`, `bcrypt` |
| G | Medium | `info` prints the database password | `src/dbutils.ts:35` |
| H | Medium | `chpass` does not update `updated_at` | `src/dbutils.ts:134-141` |
| I | Low | `help` needs database settings | `src/db.ts:50` |
| J | Low | `add`, `chpass`, `del` and `check` hide the real error | `src/dbutils.ts` catch blocks |
| K | Low | `del` with no argument prints the usage for `add` | `src/dbutils.ts:155` |
| L | Low | The docs say every variable is required; the code does not require port or password | `apps/docs/auth/index.md` |

## Evidence

**B and C: missing `await`.** `if (!preCheck())` tests a promise, which is always truthy,
so the check never blocks anything. It also keeps running in the background and races with
`db.destroy()`. Adding `await` in a scratch copy fixed both:

| Command | Hung, current | Hung, with `await` |
|---|---|---|
| `list` | 4 of 6 | 0 of 6 |
| `check`, right password | 4 of 6 | 0 of 6 |
| `check`, wrong password | 3 of 6 | 0 of 6 |

Before `init`, `list` currently dies with a stack trace. With `await` it prints
"schema has not been created".

**D: exit codes.** `check` exited 0 for a wrong password and for an unreachable database.
So `auth check "$u" "$p" && grant_access` grants access to anyone.

**F: 72 bytes.** A user added with 72 `x` characters plus `AAA` passed `check` with the same
72 characters plus `ZZZ`.

**H: `updated_at`.** The column has no `ON UPDATE` clause, and `chpass` writes the old value
back. It was unchanged after a password change.

**Why nothing caught A.** Knex is CommonJS. TypeScript and the bundler both accept the named
import, and only Node rejects it, when the program runs. CI never runs an `auth` bin.
