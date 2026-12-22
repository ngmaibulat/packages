# Findings

Tested on 2026-12-23 with knex 3.3.0, `mysql2` 3.27.0 and Node 26.13.1, against throwaway MySQL
8.4.13 and MariaDB 12.3 containers. Certificates came from a test CA.

knex passes `connection.ssl` through to `mysql2` unchanged, so no new dependency is needed.

## What works

| Case | Result |
|---|---|
| MySQL 8.4, default login, over TLS | Logs in |
| Trusted CA, matching host name | Connects, TLS 1.3 cipher |
| Trusted CA, wrong host name, `verifyIdentity: true` | Refused |
| Untrusted or self-signed certificate | Refused |
| Server without TLS | Refused with `HANDSHAKE_NO_SSL_SUPPORT`; never falls back to plain |
| CA given through `NODE_EXTRA_CA_CERTS` | Works |

## Traps

**1. The host name is not checked by default.** With only `ssl: { ca }`, a certificate for
`db.example` was accepted for `localhost`. With a public CA, anyone holding any valid certificate
could pose as the database. `verify` must set `verifyIdentity: true`.

**2. MySQL's generated certificate has no host name.** Its subject is
`MySQL_Server_8.4.13_Auto_Generated_Server_Certificate`. It passes with the server's own `ca.pem`
from its data directory, but only without the name check. This is the main use for `verify-ca`.

**3. With an IP address, the wrong name is checked.** `mysql2` gives Node no name for an IP
address, so Node compares the certificate with `localhost`. Connecting to `127.0.0.1`:

| Certificate for | Expected | Actual |
|---|---|---|
| `IP:127.0.0.1` | accepted | refused |
| `DNS:localhost` | refused | accepted |

So for any IP address, `verify` would refuse correct certificates and accept a `localhost` one.

**4. MySQL 8 without TLS can work by accident.** After one TLS login, the server remembers the
account and plain logins succeed, until `FLUSH PRIVILEGES` or a restart. A setup can therefore
work and later stop. Tests must clear this first or they prove nothing.

**5. A CA file that is not a certificate is ignored.** `ca: "not a cert"` led to "self-signed
certificate in certificate chain", which points at the wrong problem. Check the file ourselves.

**6. MariaDB's automatic certificate cannot be verified this way.** It is self-signed, with no CA
file to trust. A MariaDB server needs a configured certificate.
