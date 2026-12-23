# 11. `@aibulat/restclients` and `@aibulat/funtest`

**Status:** released as `restclients@5.1.0` and `funtest@0.0.21` (2026-12-23). [Audit](../004-plan-audit/README.md). GitHub's docs confirm `order` for all three
search endpoints; `direction` is not a parameter there.

Smaller bugs only. The public APIs were not called.

## Findings: restclients

Paths are relative to `packages/restclients/src/`.

| # | | Finding | Location |
|---|---|---|---|
| 1 | A | GitHub search sends `direction`, but the API is believed to expect `order`. Check GitHub's docs first. | `github/services.ts:35, 174-190` |
| 2 | A | OpenMeteo `geocode()` and `archive()` ignore a custom `baseUrl`, so mocked setups call the public servers, with client-wide parameters such as an API key attached | `openmeteo/services.ts:51, 60` |
| 3 | A | With `timeout` set, the caller cannot cancel while the body is downloading | `core/client.ts:126, 272` |
| 4 | A | The World Bank docs examples always return `[]`: they pass the response instead of its JSON | `apps/docs/restclients/worldbank.md` |

**Smaller:**

- A: `basicAuth` throws on characters outside Latin-1
- A: a `ReadableStream` body throws in Node, because `duplex` is missing
- A: `encodeSegment('..')` still changes the path
- A: `getPage()` sends the token to any host it is given
- R: `getUserFollowers` and `searchUsers` are typed as returning full users
- R: `Geo` in jsonplaceholder is typed as numbers, but the sample data has strings
- R: docs mention `api.users()`, which does not exist; the wrong timeout error name for reqres; and the
  wrong return type for ipinfo's `field`

## Findings: funtest

| # | | Finding | Location |
|---|---|---|---|
| 5 | A | `funtest my.test.js` looks in the package's folder, not yours | `packages/funtest/bin/run.sh:22` |
| 6 | R | The README says `pnpm test`, which does not exist | `packages/funtest/README.md` |

## Work, in order

1. **Security:** `getPage()` sends the token only to the client's own host.
2. **OpenMeteo:** add separate base URL options for geocoding and archive. **Decide** what a custom
   `baseUrl` alone should do; proposed: use it for all three.
3. **GitHub search:** once confirmed, map `direction` to `order`, keeping the public option name.
4. **Cancellation:** keep listening to the caller's signal until the body has been read.
5. **Smaller fixes and types.** Correcting types can break users' builds, so put it in the release notes.
6. **funtest:** resolve paths from the caller's folder, and fix the README.
7. **Docs:** correct the examples.

## Tests

- Stubbed `fetch`, asserting the exact URL and headers for findings 1 and 2 and for `getPage()`
- Cancel during a slow body, with and without `timeout`
- Type-check the docs examples, so they cannot drift again
- Run `test:live` by hand after the GitHub change
