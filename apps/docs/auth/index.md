# @aibulat/auth

Manage a `users` table of bcrypt-hashed credentials from the command line, and
hash or verify a password on its own. Three bins: `auth`, `bcrypt` and
`bcrypt-compare`.

The database is MySQL or MariaDB, reached through [knex](https://knexjs.org/) and
`mysql2`.

## Install

```bash
npm install -g @aibulat/auth
```

## Hashing on its own

Neither of these touches the database:

```bash
bcrypt 'P@ssw0rd'
# $2a$10$07okrFScBYiAXXpaMLyq/uvExcWXOw4B.rxaY0MtOWl6Rtl1IPsbW

bcrypt-compare 'P@ssw0rd' '$2a$10$07okrFScBYiAXXpaMLyq/uvExcWXOw4B.rxaY0MtOWl6Rtl1IPsbW'
# Hash match!
```

## Configuration

`auth` reads a `.env` from the working directory:

```bash
AUTH_DB_DRIVER = "mysql2"
AUTH_DB_HOST = "127.0.0.1"
AUTH_DB_PORT = "3306"
AUTH_DB_USER = "admin"
AUTH_DB_PASS = "P@ssw0rd"
AUTH_DB_NAME = "userdb"
```

Only MySQL and MariaDB are supported. `AUTH_DB_HOST`, `AUTH_DB_USER` and
`AUTH_DB_NAME` are required. `AUTH_DB_PORT` defaults to `3306`, `AUTH_DB_PASS` to no
password, and `AUTH_DB_DRIVER` to `mysql2`, the only accepted value.

### TLS

Connections are not encrypted unless you set `AUTH_DB_TLS`. Default MySQL 8 accounts
(`caching_sha2_password`) can only log in with it on.

| `AUTH_DB_TLS` | Certificate checked | Host name checked | Use it for |
|---|---|---|---|
| `off` (default) | – | – | a database on the same machine |
| `verify` | yes | yes | everything else |
| `verify-ca` | yes | **no** | IP addresses, and the certificate MySQL generates for itself |

`AUTH_DB_TLS_CA` is the path to a PEM file with the authority that signed the server's
certificate. A relative path starts at the working directory. `verify-ca` requires it;
without it, `verify` trusts the public authorities that Node does.

MySQL generates a certificate when it is first set up, and its authority is `ca.pem` in
the data directory. Copy that file from the server, usually `/var/lib/mysql/ca.pem`:

```bash
AUTH_DB_TLS = "verify-ca"
AUTH_DB_TLS_CA = "/etc/auth/mysql-ca.pem"
```

That certificate names no host, so `verify` refuses it. MariaDB's automatic certificate
has no authority file; give the server a certificate of your own to use TLS with it.

`verify` needs a host name in `AUTH_DB_HOST` and refuses an IP address. There is no mode
that encrypts without checking the certificate, because a fake server would then be sent
the password. If the server has TLS turned off, `auth` stops instead of connecting
unencrypted.

## Commands

```bash
auth help                     # show available commands
auth info                     # show database connection details
auth ping                     # check the db connection
auth init                     # create the users table
auth list                     # list users
auth add <email> <password>   # create a user
auth delete <email>           # delete a user (alias: del)
auth chpass <email> <pass>    # change a password
auth check <email> <pass>     # verify a user/password pair
```

`auth init` refuses if the `users` table already exists.

New passwords are limited to 72 bytes, because bcrypt ignores everything after that.
`auth add`, `auth chpass` and `bcrypt` refuse longer ones. `auth check` and
`bcrypt-compare` still accept them, so existing users are not locked out.

## Exit codes

| Code | Meaning | Examples |
|---|---|---|
| 0 | Yes, or done | password correct, user added, empty `list` |
| 1 | No | wrong password, unknown user, user or table already exists, hash mismatch |
| 2 | Could not run | bad usage, missing settings, database unreachable, no schema, password too long |

Up to `0.0.11`, `auth check` exited 0 even for a wrong password or an unreachable
database, so `auth check "$u" "$p" && ...` always continued. Failures now go to stderr.
