# @aibulat/http

An HTTPie-style command line HTTP client where **the method is the command**, with
first-class support for the **QUERY** method. Zero runtime dependencies — nothing but
Node builtins.

## Install / upgrade

```bash
npm install -g @aibulat/http
npm update -g @aibulat/http
which httpc get post
```

Needs **Node ≥ 26**.

## Use

Each method is its own command, so the verb is the thing you type:

```bash
get httpbin.org/get
post httpbin.org/post name=aibulat active:=true
put httpbin.org/put < payload.json
query httpbin.org/anything q=search
```

Redirected output is the body exactly as the server sent it. `--pretty format` re-indents JSON.

`httpc` is the same client with the method as an argument:

```bash
httpc GET httpbin.org/get
httpc --help
```

## Input from stdin

Piped input becomes the request body, and turns `httpc URL` into a POST. In a `while read` loop, or
in any script whose own stdin is not meant for the request, that takes the rest of the input away
from the loop. Use `--ignore-stdin` there:

```bash
while read -r u; do httpc --ignore-stdin "$u"; done < urls.txt
```

`--timeout` also limits how long a silent stdin is waited for.

## Credentials

`http://user:pass@host` is sent as basic auth. `--verbose` and `--offline` hide the value of every
header that looks like a credential. After a redirect to another site only headers known to be
harmless are sent on (`Accept*`, `Cache-Control`, `Content-Type`, `Range`, `User-Agent` and a few
more); `Authorization`, cookies, API keys and all custom headers are not.

Saved files are complete or not there: the download goes to a temporary file first, so a failed one
leaves the existing file alone.

## The opt-in shortcuts

`head` and `patch` are real commands on most systems — coreutils `head` and GNU
`patch` — and npm's global bin directory usually comes before `/usr/bin` on `PATH`.
Installing them by default would shadow those tools system-wide, so they are opt-in:

```bash
httpc link head patch     # symlink them next to the httpc shim
httpc unlink head patch   # and take them back off
```

`httpc link` tells you what each new link now shadows, and refuses to replace anything
it did not create itself.

## Notes

- The programmatic surface (`import { parseArgv, buildRequest, send } from '@aibulat/http'`)
  exists, but the CLI is the primary interface.
- Not supported on Windows for `link`/`unlink`; define a `doskey` alias instead.
