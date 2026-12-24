# @aibulat/sendeml

Send raw `.eml` files to an SMTP server — one file, a directory, or a
[Haraka](https://haraka.github.io/) queue directory, which has its own binary
envelope format that this reads directly.

## Install

```bash
sudo npm i -g @aibulat/sendeml
```

Or without installing:

```bash
npx @aibulat/sendeml@latest -h
```

## Configuration

A `.env` in the working directory, or the same variables in the environment:

```bash
SMTP_HOST="smtp-server"
SMTP_PORT="25"
SMTP_USER=""
SMTP_PASS=""
SMTP_TLS=""

LOG_DIR="./log"
LOG_LEVEL="info"
```

Leave `SMTP_USER` and `SMTP_PASS` empty for an unauthenticated relay.

### Encryption

`SMTP_TLS` says how the connection is encrypted:

| Value | Meaning |
| --- | --- |
| `implicit` | Encrypted from the first byte, usually port 465 |
| `starttls` | Switch to encryption with STARTTLS, or fail before logging in |
| `opportunistic` | STARTTLS if the server offers it, otherwise no encryption |

If it is not set, port 465 means `implicit`. With `SMTP_USER` set and a server that is not
`localhost`, `127.0.0.1` or `::1`, it is `starttls`, so that a password is never sent unencrypted.
Everything else is `opportunistic`.

Certificates are always checked. For a private certificate authority, set Node's own
`NODE_EXTRA_CA_CERTS` to its certificate file. It has to be in the environment: Node reads it before
`.env` is loaded.

### Amazon SES and SendGrid

Both accept ordinary SMTP, so they need only settings.

```bash
# Amazon SES: use the endpoint of your region
SMTP_HOST="email-smtp.eu-west-1.amazonaws.com"
SMTP_PORT="587"
SMTP_USER="<SMTP user name>"
SMTP_PASS="<SMTP password>"
```

SES has SMTP credentials of its own, separate for each region. They are not your AWS access keys; create
them in the SES console under *SMTP settings*.

```bash
# SendGrid: the user name is the word "apikey"
SMTP_HOST="smtp.sendgrid.net"
SMTP_PORT="587"
SMTP_USER="apikey"
SMTP_PASS="<API key with Mail Send permission>"
```

## Commands

```
ping [options]      Test SMTP server by sending a generated message
send [options]      Send eml file
senddir [options]   Send eml files from a dir
hsenddir [options]  Send eml files from a Haraka Queue dir
gen [options]       Write one eml file for each row of data, from a template
gen-test [options]  Write labelled messages that test your own mail filters
hview [options]     View file from Haraka Queue dir
ls [options]        List eml files in a dir
help [command]      display help for command
```

`ping`, `send` and `senddir` take `-s/--sender` and `-r/--rcpt`; `hsenddir` reads both from the
queue file. All four take `--debug` to print the SMTP conversation.

Files are sent as they are, whatever charset they are in, with one exception that SMTP requires: a line
that ends in a bare LF is sent with CRLF.

## Sending

`send` and `senddir` need `-s` and either `-r` or `--headerRcpt`; without them they exit with 2 (since
`0.6.0`; before, they used addresses at `example.com`). `ping` still has those defaults. `-r` can be repeated.
An address with a space, a comma or a second `@` before the domain needs quotes: `'"john doe"@example.com'`.

`send -f -` reads the message from standard input, so any tool that can print one can send one:

```bash
cat message.eml | sendeml send -f - -s me@example.com -r you@example.com -r other@example.com
```

`senddir` and `hsenddir` send all their messages in order, over one connection that is renewed after 100
messages or when the server closes it. They end with a line such as `3 sent, 1 temporary, 1 permanent`.

| Failure | Example | What happens |
| --- | --- | --- |
| The server cannot be used | No connection, failed encryption, wrong password | The run stops and nothing else is tried |
| The sender is refused (`senddir`) | `553` to `-s`, which all messages share | The same |
| Temporary | An answer such as `451`, or a connection lost partway | The file stays, and the next run tries it again |
| Permanent | An answer such as `550` | The file stays, or moves to `--failDest <dir>` if that is given |

Ctrl-C, or `SIGTERM`, stops after the current message, so that it is moved and not sent again. The exit code is
1 if messages are left. A second one stops at once, and that message may then be sent twice.

There is no waiting and no retry inside a run: run the command again, for example from cron.

A second run on the same directory exits with 2 while the first is busy. Each run puts a hidden
`.sendeml-<host>-<pid>.lock` in the directory for this. One left by a crash is ignored, unless it is from
another machine: then the error names the file to delete.

`senddir` sends every file in the directory, whatever its name, except hidden ones (`.gitkeep`). An empty
file is an error and stays.

`--max <n>`, on `senddir` and `hsenddir`, stops after `n` messages were sent. Those that fail do not count, so
a few bad files cannot block the rest, and a run may try more than `n`.

## Profiles

Settings for several servers go in `~/.sendeml.json`, and every command that sends takes
`--profile <name>`:

```json
{
    "profiles": {
        "ses": { "host": "smtp.example.com", "port": 587, "tls": "starttls", "user": "me", "pass": "secret" },
        "lab": { "host": "localhost", "port": 2525 }
    }
}
```

`host` is required. A profile replaces **all** `SMTP_*` and `DKIM_*` settings; nothing is mixed in, so a
password from `.env` cannot reach the server of a profile. Without `--profile` the file is not read.
Protect it with `chmod 600 ~/.sendeml.json`.

## DKIM signing

| Variable | In a profile | Meaning |
| --- | --- | --- |
| `DKIM_DOMAIN` | `dkim.domain` | The signing domain |
| `DKIM_SELECTOR` | `dkim.selector` | The name of the key in DNS |
| `DKIM_KEY` | `dkim.key` | Path to the RSA private key, a PEM file without a passphrase |

Set all three or none. In a profile, a relative path starts at your home directory. A message that already
has a signature of the same domain is not signed again.

Signing alone proves nothing. The public key must be in DNS, at `<selector>._domainkey.<domain>`, and for
DMARC the signing domain must match the domain of the `From` address.

## Messages from a template

`gen` writes one `.eml` file for each row of data. Writing and sending are separate steps, so you can look
before anything leaves:

```bash
sendeml gen -t welcome.txt --html welcome.html -j people.json -o ./out
sendeml ls -d ./out
sendeml senddir -d ./out --moveDest ./sent -s me@example.com --headerRcpt
```

The text template has headers, an empty line, and the body. `From` is required; `To`, `Cc`, `Reply-To` and
`Subject` are allowed.

```
From: me@example.com
To: {{email}}
Subject: Welcome, {{name}}

Hello {{name}}
```

The placeholders are [Handlebars](https://handlebarsjs.com/). Values are escaped in the HTML part only.

The data is one of:

- `-j people.json`: a JSON array of objects
- `--sqlite app.db --query "SELECT name, email FROM users"`: the result of a single `SELECT`. The database
  is opened read-only.

Nothing is written unless every row is good. A missing field, an empty value (`null` in JSON, `NULL` in the
database), an invalid address, or data that would add a recipient stops the command and names the row. The
output directory must exist and be empty. In <code v-pre>{{#if nick}}</code> or <code v-pre>{{#each
items}}</code>, some rows may lack the field, but it is an error if no row has it. Fields inside a list that is
empty in every row are not checked. If a name can contain a comma, put quotes around it in the template: `To:
"NAME" <EMAIL>`.

`--headerRcpt`, on `send` and `senddir`, takes the recipients of each message from its `To`, `Cc` and `Bcc`
instead of `-r`, and removes `Bcc` before sending. A recipient without an address, as in `To: bob, ann@example.com`, is an error, and the message is not sent.
`postmaster` alone is allowed, there and in `-r`.

If the message was sent on by somebody, and so has `Resent-To`, `Resent-Cc` or `Resent-Bcc`, those are the
recipients instead of `To`, `Cc` and `Bcc`. `Resent-Bcc` is removed as well.

## Testing your own mail filters

`gen-test` writes messages that a spam filter, antivirus, URL filter or SIEM rule should catch, so that you
can check that yours do. Use it only on systems you are authorised to test. Start with the two harmless
standards:

```bash
sendeml gen-test --eicar --gtube -o ./out
sendeml senddir -d ./out --moveDest ./sent -s me@example.com -r test-mailbox@example.com
```

`gen-test` sends nothing itself. Every message has an `X-Sendeml-Test` header that says what it tests, a
`[SECURITY TEST]` subject and a banner. None of these can be turned off.

| Option | What the messages have | Needs |
| --- | --- | --- |
| `--eicar` | The EICAR antivirus test file, attached | |
| `--gtube` | The GTUBE spam filter test string | |
| `--phishtank` | Known phishing URLs, written so that they cannot be opened: `hxxps://evil[.]example` | `PHISHTANK_APP_KEY` |
| `--malshare` | The SHA-256 and details of known malware, without the malware | `MALSHARE_API_KEY` |

`--count` limits the messages from each feed (10 by default). The list of a feed is downloaded at most once
an hour and kept in `~/.cache/sendeml`. `-s` and `-r` set the addresses in the messages.

### Live phishing URLs

`--live-urls` writes the real URLs, to test a gateway that rewrites or blocks links. Send these messages
only to a test mailbox that you monitor.

### Live malware

`--live-samples` attaches **real malware**. It is for an isolated lab that you own. Sending it anywhere
other than your own monitored test mailbox is likely illegal. It needs all of these:

- the option itself, with `--malshare`
- `SENDEML_TEST_AUTHORIZED`, a text that says whose lab it is for
- `yes`, typed at a terminal

The time, that text and the hashes are recorded in `live-samples.log` in `LOG_DIR` before anything is
attached, and only you can read the files.

## Examples

```bash
# prove the relay works before touching a real queue
sendeml ping -s me@example.com -r you@example.com --debug

# one file
sendeml send -s me@example.com -r you@example.com -f message.eml

# drain a Haraka queue, at most 2 messages, moving each one aside as it goes
sendeml hsenddir -d ./queue/haraka --max 2 --moveDest ./queue/moved

# look before sending
sendeml ls -d ./queue
sendeml hview -f ./queue/haraka/1699999999999_0_1_1
```

`--moveDest` is what makes `hsenddir` re-runnable: a delivered message leaves
the source directory, so an interrupted run resumes rather than double-sending.

Stop Haraka while its queue is drained, or both may send the same message. Files that Haraka is still
writing (`__tmp__...`) are left alone.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Every message was accepted |
| `1` | At least one message, or one recipient of it, was not |
| `2` | Nothing was tried: a file or directory is missing or you have no permission for it, a message is empty, or an option is wrong |

`senddir` and `hsenddir` move a message only once the server has accepted it. If a sent message cannot
be moved they stop, because the next run would send it again. A file of the same name in the target
directory is kept, and the new one gets a number. If the server takes a message for some
recipients and refuses others, it is moved and the refused addresses are printed.

## Status

`src/mailsend/` and `src/server/` are unfinished experiments that no command uses. What is planned is in
[plan 006](https://github.com/ngmaibulat/packages/tree/main/docs/plans/006-sendeml).

## Test corpus

`getsamples.sh` downloads a public spam corpus into `./queue` for manual
testing. It is not part of the test suite, which is hermetic.
