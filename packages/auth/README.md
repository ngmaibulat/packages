### Auth tool

CLI tool: check username password via sql database table

### Install

```bash
sudo npm install -g @aibulat/auth
```

### Usage

```bash
bcrypt P@ssw0rd
bcrypt-compare 'P@ssw0rd' '$2a$10$aGlpNrWF1XjTjH/d7HsPQ.XFqqeMW.A6yiqQyVf3hCYeDJeO.9Zye'
```

### Auth tool:

Create .env file with DB access details. See example:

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

MySQL 8 accounts use `caching_sha2_password` by default. `auth` connects without TLS,
where that login is refused, so the account needs `mysql_native_password` instead.

Use commands:

```bash
# show available commands
auth help

# show database connection details
auth info

# check db connection
auth ping

# create schema
auth init

# list users
auth list

# create user
auth add <email> <password>

# delete user (alias: del)
auth delete <email>

# change password for user
auth chpass <email> <password>

# check user/pass combination
auth check <email> <password>
```

New passwords are limited to 72 bytes, because bcrypt ignores everything after that.
`auth add`, `auth chpass` and `bcrypt` refuse longer ones. `auth check` and
`bcrypt-compare` still accept them, so existing users are not locked out.

### Exit codes

| Code | Meaning | Examples |
|---|---|---|
| 0 | Yes, or done | password correct, user added, empty `list` |
| 1 | No | wrong password, unknown user, user or table already exists, hash mismatch |
| 2 | Could not run | bad usage, missing settings, database unreachable, no schema, password too long |

Up to `0.0.11`, `auth check` exited 0 even for a wrong password or an unreachable
database, so `auth check "$u" "$p" && ...` always continued. Failures now go to stderr.
