# 3. Profiles and DKIM: `0.2.0`

## 1. Profiles

Settings for several servers in `~/.sendeml.json`, chosen with `--profile <name>` on every sending command:

```json
{
    "profiles": {
        "ses": { "host": "smtp.example.com", "port": 587, "tls": "starttls", "user": "me", "pass": "secret" },
        "lab": { "host": "localhost", "port": 2525 }
    }
}
```

- **A profile replaces every `SMTP_*` and `DKIM_*` setting; nothing is mixed in.** Otherwise a password
  from `.env` could go to the wrong server.
- Without `--profile` the file is not read, so nothing changes for current users.
- Exit 2 for a missing file, invalid JSON, an unknown profile (list the names), an unknown key or a value of
  the wrong type. Never print a password.
- Warn if others can read the file, and suggest `chmod 600`.
- Both sources produce one settings object, checked by one function.

## 2. DKIM signing

| Variable | Profile key | Meaning |
|---|---|---|
| `DKIM_DOMAIN` | `dkim.domain` | The signing domain |
| `DKIM_SELECTOR` | `dkim.selector` | The name of the key in DNS |
| `DKIM_KEY` | `dkim.key` | Path to the private key, a PEM file |

- nodemailer signs raw messages itself (tested), so this needs no new runtime dependency.
- All three or none; anything else exits 2, and so does a key that cannot be read.
- nodemailer adds a second signature to a message that already has one (tested). That is allowed, but skip
  signing if there is already one for the **same** domain, which is likely in a Haraka queue.
- Document what signing cannot do: the public key must be in DNS, and for DMARC the domain must match the
  `From` address.

## Tests

- Profile chosen, with other `SMTP_*` values set: only the profile's values are used
- Each error above exits 2 before a connection is opened
- The signature on the message **as received** verifies, with 8-bit text, bare LF line endings and lines
  that start with a dot. Verify it with separate code, not with nodemailer. `mailauth` (MIT) is a candidate
  dev dependency; check that it can take the public key without DNS, since tests stay offline.
- A message already signed for the domain is not signed again

## Done when

- A signed message to a real mailbox shows `dkim=pass` in its headers (needs a domain and DNS access)
