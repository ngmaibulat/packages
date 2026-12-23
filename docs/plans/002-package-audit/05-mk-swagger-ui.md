# 5. `mk-swagger-ui`

**Status:** released as `mk-swagger-ui@1.1.0` (2026-12-23). [Audit](../004-plan-audit/README.md). `clean` goes by the marker only; it does not
accept a matching git remote, because that could be your own clone.

Paths are relative to `packages/mk-swagger-ui/src/`.

## Findings

| # | | Finding | Location |
|---|---|---|---|
| 1 | C | **`clean` deletes folders it did not create.** Any `./scalar`, `./swagger-ui` and so on is removed without asking, including your own files. | `clean.ts:16-26` |
| 2 | A | One malformed request (`GET /%E0%A4%A` or `GET //`) stops the preview server | `serve.ts:51-52` |
| 3 | A | `types` can emit invalid TypeScript (`first-name`, `foo.Bar`). Arrays, enums, `allOf` and `$ref` at the top level become empty interfaces. Optional fields look required. | `types.ts:93-121` |
| 4 | A | YAML conversion changes the document: merge keys stay as `<<`, and large integers lose digits | `build.ts:67` |
| 5 | A | External `$ref`s are neither bundled nor reported, so the output is incomplete | `build.ts` |

**Smaller (A):** stack traces for a port in use, an empty schema or `-o` naming a file; an empty document
builds as `null` and exits 0; a bad port is only rejected after building; importing the package runs the
CLI.

## Work, in order

1. **`clean`:** when `get` clones a repository, leave a marker file in it. Delete only folders that
   have the marker. For others, check that the git remote matches the expected repository, else skip
   the folder and say so. Add `--force` for the old behaviour.
2. **Server:** return 400 for requests it cannot parse.
3. **`types`:** quote names where needed, honour `required`, and support arrays, enums, `allOf` and
   `$ref`. Fields becoming optional can break users' builds, so put it in the release notes.
4. **YAML:** resolve merge keys. Warn about integers beyond the safe range.
5. **External `$ref`s:** warn first; bundle later if needed.
6. Clear messages for the smaller cases, and check the port before building.

## Tests

- `clean` leaves an unmarked folder alone and removes a marked one
- The server still answers after each malformed request
- Generated types compile, using a schema that covers each case above
