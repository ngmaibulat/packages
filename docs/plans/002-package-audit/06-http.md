# 6. `@aibulat/http`

**Status:** released as `http@0.2.0` (2026-12-23). [Audit](../004-plan-audit/README.md). `httpc URL` with piped input is still a POST.
`Host:x` cannot work with `fetch`, so it is now refused with an explanation instead of ignored.

Paths are relative to `packages/http/src/`.

## Findings

| # | | Finding | Location |
|---|---|---|---|
| 1 | C | **The password prompt shows the password** on screen | `stdin.ts:27` |
| 2 | A | `X-Api-Key` and `Proxy-Authorization` are forwarded on redirects to other sites. `Authorization` and `Cookie` are removed correctly. | `request.ts:485` |
| 3 | C | A failed `-o` download destroys the existing file, and the error blames the disk | `render.ts:209` |
| 4 | C | JSON output changes data, even when piped: large integers lose digits. Also (A) `1e400` becomes `null` and duplicate keys are dropped. | `render.ts:256`, `json.ts:33` |
| 5 | A | Large integers in request items (`id:=…`) are changed the same way | `items.ts:85` |
| 6 | C | In `while read u; do httpc $u; done`, the first call becomes a POST with the remaining lines as its body. `delete $u` also sends them (A). | `cli.ts:63`, `request.ts:348` |
| 7 | A | An open, idle input pipe hangs `httpc`, `delete` and `post`; `--timeout` does not help | same |
| 8 | A | Piped binary data is corrupted when there is no content type; ISO-8859-1 text is mangled | `render.ts:229, 254, 265` |
| 9 | A | `get url \| head -1` crashes with `EPIPE` on large responses | `render.ts` |
| 10 | A | `http://user:pass@host` never works, and the error prints the password | `request.ts:441` |
| 11 | A | `query -L` drops the body on a 301 or 302 | `request.ts:410` |

**Smaller (A):**

- `--verbose` and `--offline` hide only `Authorization`, not cookies or API keys
- `Host:x` is ignored, and `Content-Type:` does not remove the header as documented
- `httpc localhost name=x` treats `localhost` as the method
- Adding `x==1` re-encodes the existing query, which can break signed URLs
- `--form bio=@file` trims whitespace, and `--raw` silently discards body fields
- A 204 response with `-o` or `-d` exits 1
- Event streams print nothing until they end

`httpc link` was checked and does not overwrite files.

## Work, in order

1. **Secrets (1, 2, 10).** Stop the echo. Pull credentials out of the URL, use them as basic auth, and
   never print them. On a cross-site redirect, also drop `Proxy-Authorization` and API key headers.
   Hide the same headers in verbose output. Custom header names cannot all be known, so consider
   dropping every user-supplied header that is not known to be safe.
2. **Files (3).** Download to a temporary file beside the target and rename on success.
3. **Exact output (4, 5, 8).** When output is not a terminal, write the original bytes. For display,
   re-indent JSON without parsing numbers. Send `:=` values as typed once they are known to be valid.
4. **Input (6, 7).** Add `--ignore-stdin`, never read input for `--version` or `--help`, and apply
   `--timeout` to reading it. **Decide:** should `httpc URL` with piped input still become a POST?
   HTTPie does this, so the proposal is to keep it and document the loop case.
5. **`EPIPE`, `query` redirects, smaller items.**

## Tests

- Password prompt in a pseudo-terminal: the password never appears in the output
- Redirect between two local servers: list the headers the second one receives
- Interrupted `-o` leaves the old file unchanged
- Piped output equals the server's bytes, for JSON, binary and Latin-1
- Idle input pipe with `--timeout 1` ends on time
