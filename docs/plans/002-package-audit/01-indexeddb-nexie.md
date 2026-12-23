# 1. `@aibulat/indexeddb`: Nexie

**Status:** released as `indexeddb@0.2.0` and `indexeddb-impl@0.2.0` (2026-12-23). [Audit](../004-plan-audit/README.md). All findings reproduced and are fixed.

Found on the way, by the random comparison with Dexie: `a.limit(2).or(b)` ignored the limit, and an
async `populate` subscriber that threw was ignored like an upgrader. Both are fixed. The tests also ran
in Chromium and Firefox. One existing test cannot pass there: awaiting a `rw!` scope inside another
write scope waits forever, because browsers run one writer per database at a time. It is documented.

Nexie (`./nexie`) has several data-loss bugs. The low-level `.` entry had none in spot checks,
and `indexeddb-impl` has one minor bug. Paths are relative to `packages/indexeddb/src/nexie/`.

"Dexie" means the same script gave the expected result on Dexie 4.4.7.

## Findings

### Data loss

| # | | Finding | Location |
|---|---|---|---|
| 1 | C | An empty query with `limit`, `first` or `or` matches real rows. `anyOf([]).limit(2).delete()` deleted 2 of 3; `anyOf([]).or('age').equals(2).delete()` deleted all. An unindexed first branch before `or()` also matches everything instead of throwing. | `classes/where-clause.ts:109-116`, `classes/collection.ts:302-321, 528` |
| 2 | C | Parallel writes in one transaction are lost: `all([update(1,{a:1}), update(1,{b:1})])` saves only `b`. Dexie saves both. | `classes/transaction.ts:251-328` |
| 3 | C | An async upgrader that throws is ignored: `open()` succeeds and the version moves on. Dexie rejects and stays at the old version. | `classes/nexie.ts:757-759` |
| 4 | C | Upgrading through two versions, when the first upgrader writes, rejects with `InvalidStateError` but leaves the database at the new version without its new table. Reopening does not repair it. | `live-query/observability-middleware.ts:154`, `classes/nexie.ts:747-759` |
| 5 | C | `a.or(b).and(f)` applies `f` only to branch `b`, so a delete would hit rows it should skip | `classes/collection.ts:181` |
| 6 | C | `update(1, {id: 5})` leaves both rows. Dexie moves it. | `classes/collection.ts:656-661` |
| 7 | A | A caught failure in a nested transaction still commits its partial writes. Dexie aborts everything. | `classes/transaction.ts:231` |
| 8 | A | An upgrader cannot read a table dropped in the same or a later version, so "copy, then drop" fails. If the upgrader is async, finding 3 hides it. | `classes/nexie.ts:731, 748, 791-793` |

### Hangs, stale views, hidden errors

| # | | Finding | Location |
|---|---|---|---|
| 9 | A | After a forced connection close, the next query loops forever and starves timers | `classes/nexie.ts:584-589, 663-668` |
| 10 | A | `close()` during `open()` is ignored; open/close/open leaks a connection and `Nexie.delete()` then hangs | `classes/nexie.ts:573-579, 885-895` |
| 11 | A | `liveQuery` misses a write made during a re-run | `live-query/live-query.ts:154-163` |
| 12 | A | `liveQuery` misses `add` on an index containing the generated id, such as `++id,[name+id]` | `live-query/observability-middleware.ts:225` |
| 13 | A | `bulkUpdate` hides failures and resolves to 0. Dexie throws `BulkError`. | `classes/table.ts:638-641` |
| 14 | C | `where('id')` throws `SchemaError` on a simple primary key; only `':id'` works | `dbcore/index-resolver.ts:64-128` |

### Smaller

- A: the `updating` hook corrupts property names containing dots (`hooks/hooks-middleware.ts:310-312`)
- A: `creating` hooks ignore a returned key on tables without inline keys (`:287`); `bulkPut` mixing
  keyed and keyless rows throws (`:263`)
- A: `table.clear()` skips `deleting` hooks, though the README says they fire (`:184-190`)
- A: `where({name, tags})` with a multiEntry index depends on key order (`classes/table.ts:452`)
- A: `uniqueKeys()` on a compound prefix returns duplicates (`classes/collection.ts:425`)
- A: `limit(2).limit(5)` gives 5, `offset()` calls do not add up, and `reading` hooks stay active
  after unsubscribing
- A: after a write, awaiting a foreign promise gives `PrematureCommitError`, not the documented
  `ForeignAwaitError`
- A: an older declared version cannot open a newer database. Dexie can.
- A: `indexeddb-impl/src/lib/ObjectStore.ts:211`: aborting a `put` with an explicit key does not
  restore the key generator

## Work, in order

1. **Comparison harness.** A test helper that runs one scenario on Nexie and on Dexie, both over
   `indexeddb-impl`, and compares results. Dexie is already in the workspace. It stays a dev
   dependency, and no Dexie code is copied.
2. **Empty queries (1).** Represent "matches nothing" explicitly instead of as `limit: 0`, and
   respect it in every terminal method and `or()` branch.
3. **Upgrades (3, 4, 8).** Await the upgrader's result and abort on failure. Register the
   observability commit listener outside the upgrader's zone. Drop tables only after all upgraders.
4. **Transactions (2, 7).** Tie lock ownership to the individual operation, not the caller's zone.
   A failed nested scope must abort its parent.
5. **Collections (5, 6, 14).** Apply `and()` to all branches, handle primary key changes, and
   resolve the primary key by name.
6. **Lifecycle (9, 10).** Clear `openPromise` on a forced close; make `close()` cancel a pending open.
7. **liveQuery and errors (11, 12, 13).** Re-check writes against the ranges of the run in
   progress. Widen when a generated key is part of the index.
8. The smaller items, then the README's "Differences from Dexie".

Steps 3 and 4 touch the zone code. Read the zone rules in `CLAUDE.md` first.

## Tests

- One test per finding, run under both Node and Bun with identical totals
- Test transactions on an already open database as well as a lazily opened one
- A randomised query comparison against Dexie, including `or()`, `and()` and empty lists

## Release

- Release after step 5 rather than waiting for everything: that covers all the data-loss bugs.
- `dist/index.js` must not change; the build checks its digest.
- List behaviour changes in the CHANGELOG. Some code may rely on the old behaviour.
- **Your own data:** databases upgraded with an affected version may have a new version number but
  an unfinished migration. Check any project already using Nexie.
