# 5. Security test corpus: `0.4.0`

A generator that builds `.eml` test messages for checking that **your own** mail security controls —
spam filters, antivirus at the gateway, URL rewriting, SIEM detection rules — actually fire. It is the
`sendeml` answer to the `PhishTank` and `Malshare` wishes, scoped so that it tests controls rather than
helping to get past them.

## Who this is for, and the one rule

This is for a defender exercising infrastructure they are authorised to test: the SIEM project's own lab,
a staging mail gateway, a test mailbox. Every message it writes is a **labelled test message**, and the
default output is harmless by construction. It is not a phishing or malware delivery tool, and the design
below keeps it from being turned into one:

- Nothing is ever sent by `gen-test` itself. It writes files to a directory; sending is a separate,
  deliberate `senddir` to an address you choose — normally your own test mailbox.
- Every generated message carries an `X-Sendeml-Test: <reason>` header and a visible banner in the body
  saying it is a security test. A test the filter catches is the point; a message that looks like real
  mail is not.
- The safe, offline standards are the default. The live feeds are opt-in, and even then default to a form
  that a mail filter can detect but a clicking user cannot be harmed by.

## 1. The safe defaults, offline

`sendeml gen-test --eicar -o ./out` and `sendeml gen-test --gtube -o ./out`.

- **EICAR**: the 68-byte antivirus test string, attached as `eicar.com.txt`. It is defined for exactly
  this — every antivirus recognises it and no real machine is harmed. The string is embedded in the code.
- **GTUBE**: the spam-filter test string, placed in the body. SpamAssassin and others score it as spam on
  sight. Also embedded.

These need no network and are the recommended first test of any gateway. They go in the README as the
primary example.

## 2. The live feeds, opt-in

`--phishtank` and `--malshare` build a corpus from those public feeds, each behind its own flag, each
needing its own API key in the environment (`PHISHTANK_APP_KEY`, `MALSHARE_API_KEY`). Without a key the
command exits 2 and says which key is missing. Respect each feed's published rate limit; cache the
downloaded index under the user's cache directory so a re-run does not hammer them.

**PhishTank** gives known phishing URLs. The generated message is a test of URL filtering, so:

- The URL is **defanged by default** — written `hxxps://`, host bracketed — so opening the file cannot
  navigate anywhere. A filter that scans message text still sees the host. `--live-urls` writes the real
  `https://` URL, for testing a gateway that rewrites or blocks links; it prints a one-line warning that
  the output now contains live phishing links and should go only to a monitored test mailbox.
- Each message names the PhishTank id it came from, so a SIEM hit can be traced back.

**Malshare** gives malware samples. This is the sharpest edge, so it is the most constrained:

- The default attaches only the sample's **SHA-256 hash and metadata**, not the sample — enough to test
  that a SIEM correlates a known-bad hash, with nothing executable on disk. This is the recommended mode.
- `--live-samples` attaches the real sample. It requires, together: the flag, a non-empty
  `SENDEML_TEST_AUTHORIZED=<free text>` in the environment stating whose lab this is, and a typed `yes` at
  a prompt that names how many live samples are about to be written. Every such run is logged, with the
  hashes and the authorisation string. The files are written `0600`.
- The README section for this mode states plainly: live samples are real malware, for an isolated lab you
  own, and sending them anywhere other than your own monitored test mailbox is likely illegal.

## 3. Shared

- One subcommand, `gen-test`, with the mode flags above. Output is a directory of `.eml` files, reviewable
  with the existing `ls` and `hview`, then sent with the existing `senddir`.
- `--count <n>` caps how many live-feed messages are built; default small (10).
- The corpus is generated with `0.3.0`'s header-splitting, so the test content can never inject a header
  or a stray recipient.

## Tests

All offline. The live feeds are mocked with a local server; no test reaches PhishTank or Malshare.

- EICAR and GTUBE messages contain the exact standard strings and the test header and banner
- A mocked PhishTank URL is defanged by default and live only under `--live-urls`
- A mocked Malshare entry attaches only the hash by default
- `--live-samples` without the authorisation variable, or without the typed confirmation, writes nothing
  and exits 2
- Every generated file carries `X-Sendeml-Test`

## Done when

- A gateway in the lab flags the EICAR and GTUBE messages, confirmed by hand
- `--live-samples` cannot write a sample without the flag, the authorisation variable and the confirmation
- Nothing in the suite touches the network

## Decided on 2026-12-23: `--live-samples` is included

The question was:

Whether `--live-samples` belongs in a published npm package at all, or whether the hash-only mode is the
most this tool should ever write and live samples stay a lab-only branch. Decide before building §2.
