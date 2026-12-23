### SendEml

Send raw eml files to SMTP server specified via env vars or .env file

### Install

```bash
sudo npm i -g @aibulat/sendeml
```

### Run via npx

```bash
npx @aibulat/sendeml@latest -h
```

### Use

create .env file:

```bash
SMTP_HOST="smtp-server"
SMTP_PORT="25"
SMTP_USER=""
SMTP_PASS=""
SMTP_TLS=""

LOG_DIR="./log"
LOG_LEVEL="info"
```

```
sendeml hsenddir -d ./queue/haraka --max 2 --moveDest ./queue/moved
```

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

### Commands:

```
Commands:
  ping [options]      Test SMTP server by sending a generated message
  send [options]      Send eml file
  senddir [options]   Send eml files from a dir
  hsenddir [options]  Send eml files from a Haraka Queue dir
  hview [options]     View file from Haraka Queue dir
  ls [options]        List eml files in a dir
  help [command]      display help for command
```

Stop Haraka while `hsenddir` drains its queue, or both may send the same message. Files that Haraka is
still writing (`__tmp__...`) are left alone.

### Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Every message was accepted |
| `1` | At least one message, or one recipient of it, was not |
| `2` | Nothing was tried: a file or directory is missing, or an option is wrong |

`senddir` and `hsenddir` move a message only once the server has accepted it. If a sent message cannot
be moved they stop, because the next run would send it again. A file of the same name in the target
directory is kept, and the new one gets a number. If the server takes a message for some
recipients and refuses others, it is moved and the refused addresses are printed.
