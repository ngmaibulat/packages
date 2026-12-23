# 10. `create-tsreact`

**Status:** released as `create-tsreact@0.0.34` (2026-12-23). [Audit](../004-plan-audit/README.md). drizzle-kit 0.31.11 reads `.env` and not
`.env.local`, so the advice in finding 11 was indeed wrong.

Paths are relative to `packages/create-tsreact/src/`. No overwriting of user files or shell injection
was found. Installing and building the generated apps was not tested.

## Findings

| # | | Finding | Location |
|---|---|---|---|
| 1 | A | **`api:gen` can break a working client.** Adding an endpoint can change the common path, but the old `baseUrl` is kept, giving `/v1/users/users/list`. | `index.ts` (`regenerate`), `bruno/emit.ts:28` |
| 2 | A | If every endpoint is under `/users/:id/`, `baseUrl` contains a literal `:id` | `bruno/emit.ts` (`commonPrefix`) |
| 3 | A | The npm flow fails: no `workspaces` key, and the scripts call `pnpm`. The README says npm and bun work. The missing key and `pnpm` scripts are confirmed; bun was not run. | `genRootPackageJson.ts` |
| 4 | A | `--api-env` is not saved, so a later `api:gen` fails with "pick one" | `index.ts` |
| 5 | A | Bruno bearer authentication is read but never sent | `bruno/` |
| 6 | A | Variables in query parameters are ignored, so `?api_key={{apiKey}}` is dropped | `bruno/sample.ts:49` |
| 7 | A | An unpaired `"` in a `docs` block fails the whole run | `bruno/parse.ts` (`findEnd`) |
| 8 | A | `--api-sample=all` reuses old "skipped" entries unless `--refresh` is given | `bruno/` |
| 9 | A | A timestamp default is stored as the text `CURRENT_TIMESTAMP` | `genDbSchema.ts` |
| 10 | R | The service worker caches error pages, and serves old code after a deploy until `VERSION` is changed | `genSwTs.ts` |
| 11 | R | `.env.example` recommends `.env.local`, which drizzle-kit may not read. If so, `db:push` would use the local database. | `.env.example` template |

**Smaller (A):** an app name like `{x}` generates broken code; `my app` prints an unquoted `cd`.

## Work, in order

1. **API paths (1, 2).** Compute the common prefix from whole, literal path segments only. On
   regeneration, build paths against the `baseUrl` already in the user's config. If that cannot work,
   stop and explain instead of writing files.
2. **npm (3).** Say clearly in the README and CLI output that generated projects need pnpm.
3. **API options (4 to 8).** Save `--api-env`, send bearer tokens and resolve query variables. Never
   write tokens into generated files.
4. **Templates (9, 10, 11).** Use a SQL expression for the timestamp, cache only successful responses,
   and base the cache version on the build. Check drizzle-kit's behaviour before changing the env
   advice.
5. Validate or escape app names.

## Tests

- Generate, add an endpoint outside the old prefix, regenerate, and compare the resulting full URLs
- Snapshot tests for the prefix logic, including path parameters
- A generated timestamp column holds a real time
- `test:live` by hand before release: nothing else builds the templates
