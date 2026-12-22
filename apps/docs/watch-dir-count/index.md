# @aibulat/watch-dir-count

Poll a directory's file count on an interval. When the count crosses a
threshold, run a command and send an email report. The `wdc` bin is the whole
interface — a mail-queue depth alarm, in practice.

## Install

```bash
npm install -g @aibulat/watch-dir-count
```

## Run

```bash
wdc
```

`wdc` loops until interrupted. Each tick prints the count in green, or in red
with the command and email fired, when the threshold is crossed.

## Configuration

### `.env`

```bash
INTERVAL="60"     # seconds, at least 1
THRESHOLD="100"   # count that triggers the script and the email
DIR="/var/queue"  # directory to watch
EXEC="echo {{dir}} {{count}}"   # {{dir}} and {{count}} are substituted

EMAIL_TEMPLATE="./templates/default.eml"  # optional; see below
EMAIL_FROM="wdc@example.com"
EMAIL_TO="to@example.com,another@example.com"
EMAIL_SUBJECT="Queue Report"
EMAIL_REPEAT="3600"  # optional: seconds between emails while over the threshold, 0 for only one

SMTP_HOST="smtp.example.com"
SMTP_PORT="25"
SMTP_USER=""
SMTP_PASS=""
```

A wrong value, such as `INTERVAL="abc"`, stops `wdc` at startup with a message and exit code 2.

Without `EMAIL_TO` no email is sent. Without `EMAIL_REPEAT` one is sent on every check while the count
is over the threshold; the count falling back starts over.

`EMAIL_TEMPLATE` is optional. Left unset, the bundled `templates/default.eml`
is used — resolved relative to the installed package, so it works from any
working directory. Set it only to point at a template of your own.

Handlebars fills `from`, `to`, `subject`, `directory`, `numFiles`, `date`,
`execStr` and `retcode`. Values are HTML-escaped in the body and not in the headers. `retcode` is the
exit code, or a text such as `could not start: ENOENT`.

### `log.cfg.json`

Optional, and read from the working directory. Without it, only warnings and errors are logged, to the
terminal. The schema is the one bunyan used — the
logger is [pino](https://getpino.io) now, and the file is translated into a
`pino.multistream()` over one destination per entry:

```json
{
    "name": "wdc",
    "streams": [
        { "level": "debug", "path": "./log/debug.json" },
        { "level": "info", "path": "./log/logs.json" }
    ]
}
```

The directories named in `path` are created if they are missing. `level`
accepts either the names above or bunyan's numbers (`trace` 10 … `fatal` 60),
which are pino's too. Each line is JSON with an ISO-8601 `time`, and `name`
tags every record.

Omit `streams` entirely to log to stdout. `"type": "rotating-file"` is
rejected — it was the one bunyan feature with no pino equivalent here; use
`logrotate` instead.

## Failure behaviour

No check can stop the loop. A missing directory, a command that cannot start, an unreadable template
and an SMTP failure are each reported on stderr, and the next check runs as usual. The email goes out
whatever the command did.
