import { exceptions } from '../errors/errors.ts';
import { cmp, isValidKey } from '../functions/cmp.ts';
import { getByKeyPath, isArray } from '../functions/utils.ts';
import {
    applyUpdateSpec,
    type UpdateSpec,
} from '../functions/prop-modification.ts';
import { toLogicalKey, type ResolvedIndex } from '../dbcore/index-resolver.ts';
import { DEFAULT_MODIFY_CHUNK_SIZE } from '../globals/constants.ts';
import { NexiePromise } from '../zone/nexie-promise.ts';
import type { Table } from './table.ts';
import type { Transaction } from './transaction.ts';
import type { WhereClause } from './where-clause.ts';
import type { DBCoreCursor, DBCoreIndexName } from '../types/dbcore.ts';
import type { IndexableType } from '../types/schema.ts';

const ModifyError = exceptions['Modify']!;

/**
 * A cursor-position decision.
 *
 * Returning false skips the record. Calling `advance(fn)` takes over cursor
 * movement -- which is how `anyOf` jumps straight to the next needle instead of
 * walking every key between. Calling `stop()` ends the iteration.
 */
export type CursorAlgorithm = (
    cursor: DBCoreCursor,
    advance: (fn: () => void) => void,
    stop: () => void,
) => boolean;

/**
 * Algorithms are stateful (a needle index, a seen-set), so they are built fresh
 * per iteration rather than stored ready-made -- otherwise reusing a Collection
 * for a second query would resume mid-state. The direction is passed in because
 * `reverse()` may be called after the operator that installed the algorithm.
 */
export type AlgorithmFactory = (dir: 'next' | 'prev') => CursorAlgorithm;

export interface CollectionContext {
    table: Table;
    resolved: ResolvedIndex;
    range: IDBKeyRange | null;
    dir: 'next' | 'prev';
    unique: boolean;
    algorithmFactory: AlgorithmFactory | null;
    /** Built afresh for each iteration, like the algorithm: `offset` counts. */
    filterFactory: (() => CursorAlgorithm) | null;
    /** Records to skip before the filters see any. */
    offset: number;
    limit: number;
    /**
     * This branch matches no record, whatever is chained onto it.
     *
     * A flag of its own rather than `limit: 0`: a later `limit(5)` or
     * `first()` replaced that limit, and `anyOf([]).limit(2).delete()` then
     * deleted real rows.
     */
    empty: boolean;
    error: unknown;
    or: Collection<any, any> | null;
    valueMapper: ((value: any) => any) | null;
}

/** A stable string form for any valid key, for de-duplication. */
function keyToString(key: unknown): string {
    if (isArray(key)) return `[${key.map(keyToString).join(',')}]`;
    if (key instanceof Date) return `D${key.getTime()}`;
    if (key instanceof ArrayBuffer || ArrayBuffer.isView(key)) {
        const bytes =
            key instanceof ArrayBuffer
                ? new Uint8Array(key)
                : new Uint8Array(
                      key.buffer,
                      key.byteOffset,
                      key.byteLength,
                  );
        return `B${Array.from(bytes).join(',')}`;
    }
    return `${typeof key}:${String(key)}`;
}

function combineAlgorithms(
    a: CursorAlgorithm | null,
    b: CursorAlgorithm,
): CursorAlgorithm {
    if (!a) return b;
    return (cursor, advance, stop) =>
        a(cursor, advance, stop) && b(cursor, advance, stop);
}

export class Collection<T = any, TKey = IndexableType> {
    _ctx: CollectionContext;

    constructor(ctx: CollectionContext) {
        this._ctx = ctx;
    }

    get db() {
        return this._ctx.table.db;
    }

    /** Prototypal clone -- cheap, and what makes the chaining API non-mutating. */
    clone(props?: Partial<CollectionContext>): Collection<T, TKey> {
        const ctx = Object.create(this._ctx) as CollectionContext;
        if (props) Object.assign(ctx, props);
        return new Collection<T, TKey>(ctx);
    }

    raw(): Collection<T, TKey> {
        return this.clone({ valueMapper: null });
    }

    // ------------------------------------------------------------ internals

    _addFilter(factory: () => CursorAlgorithm): void {
        const existing = this._ctx.filterFactory;
        this._ctx.filterFactory = existing
            ? () => combineAlgorithms(existing(), factory())
            : factory;
    }

    _addAlgorithm(factory: AlgorithmFactory): void {
        const existing = this._ctx.algorithmFactory;
        this._ctx.algorithmFactory = existing
            ? (dir) => combineAlgorithms(existing(dir), factory(dir))
            : factory;
    }

    private _read<R>(
        fn: (trans: Transaction) => R | PromiseLike<R>,
    ): NexiePromise<R> {
        // A collection built from an invalid operator carries its reason and
        // must never reach a cursor -- the fast paths below touch the store
        // before any iteration would check.
        const error = this._error();
        if (error) return NexiePromise.reject(error);
        return this._ctx.table._trans('readonly', fn);
    }

    private _write<R>(
        fn: (trans: Transaction) => R | PromiseLike<R>,
    ): NexiePromise<R> {
        const error = this._error();
        if (error) return NexiePromise.reject(error);
        // Mutations take the write lock so sub-operations serialise rather than
        // interleaving requests into the same transaction.
        return this._ctx.table._trans('readwrite', fn, true);
    }

    /**
     * Why this query cannot run, if it cannot.
     *
     * Any branch of an `or()` can be the invalid one. Looking only at the last
     * let an unindexed first branch through, and it was then walked as an
     * unbounded range over the whole table.
     */
    private _error(): unknown {
        for (
            let branch: Collection<any, any> | null = this;
            branch;
            branch = branch._ctx.or
        ) {
            if (branch._ctx.error) return branch._ctx.error;
        }
        return null;
    }

    /**
     * The physical index this query reads, in DBCore's terms: `null` for the
     * primary key. A virtual index resolves to the compound index that backs
     * it, which is the one whose keys a mutation is compared against.
     */
    private _index(): DBCoreIndexName {
        return this._ctx.resolved.isPrimaryKey
            ? null
            : this._ctx.resolved.index!.name;
    }

    /** True when the query is a bare key range, so a getAll fast path applies. */
    private _isPlain(): boolean {
        const ctx = this._ctx;
        return (
            !ctx.empty && !ctx.algorithmFactory && !ctx.filterFactory && !ctx.or
        );
    }

    private _mapValue(value: any): any {
        const mapper = this._ctx.valueMapper;
        return mapper ? mapper(value) : value;
    }

    /**
     * Walk this branch's own index, applying the algorithm, and hand every
     * matching record to `emit`. `emit` returns false to end the walk.
     */
    private _walk(
        trans: Transaction,
        keysOnly: boolean,
        emit: (cursor: DBCoreCursor) => boolean,
    ): NexiePromise<void> {
        const ctx = this._ctx;
        if (ctx.empty) return NexiePromise.resolve();

        const algorithm = ctx.algorithmFactory
            ? ctx.algorithmFactory(ctx.dir)
            : null;

        return ctx.table.core
            .openCursor({
                trans,
                index: this._index(),
                range: ctx.range,
                reverse: ctx.dir === 'prev',
                unique: ctx.unique,
                keysOnly,
            })
            .then((cursor) => {
                // Held in an object rather than a local: the algorithm assigns
                // this from inside a callback, and TypeScript's control-flow
                // analysis would otherwise narrow the local to its initial
                // value at every use site.
                const control = { advancer: null as (() => void) | null };

                const advance = (fn: () => void) => {
                    control.advancer = fn;
                };
                const stop = () => cursor.stop();

                return cursor.start(() => {
                    control.advancer = null;
                    const include = algorithm
                        ? algorithm(cursor, advance, stop)
                        : true;

                    if (include && !emit(cursor)) {
                        cursor.stop();
                        return;
                    }

                    // Read through an explicit annotation: the assignment to
                    // null above narrows the property, and TypeScript does not
                    // widen it again for the callback that may have reassigned it.
                    const advancer = control.advancer as (() => void) | null;
                    if (advancer) advancer();
                    else cursor.continue();
                });
            });
    }

    /**
     * Iterate the whole query and hand each record of the result to `onItem`,
     * which may return false to end it.
     *
     * What `or()` joined on is a complete query of its own, with its own
     * filters, offset and limit. Its result and this branch's index are then
     * de-duplicated by primary key, and THIS collection's filters, offset and
     * limit apply to the two together. Treating them all as one flat list of
     * branches dropped the limit in `a.limit(2).or(b)`, and applied the filter
     * in `a.or(b).and(f)` to `b` alone.
     */
    private _iterate(
        trans: Transaction,
        keysOnly: boolean,
        onItem: (cursor: DBCoreCursor) => boolean | void,
    ): NexiePromise<void> {
        const ctx = this._ctx;
        const filter = ctx.filterFactory?.() ?? null;
        const joined = ctx.or as Collection<any, any> | null;
        const seen = joined ? new Set<string>() : null;

        let offsetLeft = ctx.offset;
        let limitLeft = ctx.limit;
        let stopped = false;
        const stop = () => {
            stopped = true;
        };

        if (limitLeft <= 0) return NexiePromise.resolve();

        const emit = (cursor: DBCoreCursor): boolean => {
            if (seen) {
                const id = keyToString(cursor.primaryKey);
                if (seen.has(id)) return true;
                seen.add(id);
            }
            if (offsetLeft > 0) {
                offsetLeft--;
                return true;
            }
            // `until()` asks to stop, and says separately whether the record
            // it stopped at still belongs to the result.
            if (filter && !filter(cursor, (fn) => fn(), stop)) return !stopped;
            if (onItem(cursor) === false || --limitLeft <= 0) stopped = true;
            return !stopped;
        };

        // A key cursor exposes no `value`, and user filters are written against
        // the record. So a filtered `count()` or `keys()` still has to walk a
        // value cursor -- the caller only asked not to be HANDED values, not
        // for them to be unavailable to its own predicate. Algorithms are
        // exempt: they read `cursor.key` only.
        const withoutValues = keysOnly && !filter;

        // One after the other rather than concurrently: the seen-set and the
        // limit both need a deterministic order to be reproducible.
        const before = joined
            ? joined._iterate(trans, withoutValues, emit)
            : NexiePromise.resolve();
        return before.then(() =>
            stopped ? undefined : this._walk(trans, withoutValues, emit),
        );
    }

    // -------------------------------------------------------------- reading

    toArray(): NexiePromise<T[]> {
        // `limit(0)` and the empty collections the operators build must not
        // reach getAll, where a count of 0 means "no limit" rather than "none".
        if (this._ctx.limit <= 0) return NexiePromise.resolve([] as T[]);

        return this._read((trans) => {
            const ctx = this._ctx;

            // getAll skips the per-record cursor round trip entirely. Only safe
            // when nothing has to inspect records as they go by, and only
            // forwards -- getAll has no direction argument.
            if (this._isPlain() && ctx.dir === 'next' && ctx.offset === 0) {
                return ctx.table.core
                    .query({
                        trans,
                        index: this._index(),
                        range: ctx.range,
                        limit: ctx.limit,
                        values: true,
                    })
                    .then(({ result }) =>
                        ctx.valueMapper
                            ? (result as T[]).map((value) =>
                                  this._mapValue(value),
                              )
                            : (result as T[]),
                    );
            }

            const values: T[] = [];
            return this._iterate(trans, false, (cursor) => {
                values.push(
                    this._mapValue(cursor.value),
                );
            }).then(() => values);
        });
    }

    count(): NexiePromise<number> {
        if (this._ctx.limit <= 0) return NexiePromise.resolve(0);

        return this._read((trans) => {
            const ctx = this._ctx;
            if (
                this._isPlain() &&
                ctx.offset === 0 &&
                ctx.limit === Infinity &&
                !ctx.unique
            ) {
                return ctx.table.core.count({
                    trans,
                    index: this._index(),
                    range: ctx.range,
                });
            }

            let total = 0;
            // Counting needs no values, so a key cursor is enough.
            return this._iterate(trans, true, () => {
                total++;
            }).then(() => total);
        });
    }

    primaryKeys(): NexiePromise<TKey[]> {
        if (this._ctx.limit <= 0) return NexiePromise.resolve([] as TKey[]);

        return this._read((trans) => {
            const ctx = this._ctx;
            if (this._isPlain() && ctx.dir === 'next' && ctx.offset === 0) {
                return ctx.table.core
                    .query({
                        trans,
                        index: this._index(),
                        range: ctx.range,
                        limit: ctx.limit,
                        values: false,
                    })
                    .then(({ result }) => result as TKey[]);
            }

            const keys: TKey[] = [];
            return this._iterate(trans, true, (cursor) => {
                keys.push(cursor.primaryKey as TKey);
            }).then(() => keys);
        });
    }

    keys(): NexiePromise<IndexableType[]> {
        return this._read((trans) => {
            const keys: IndexableType[] = [];
            return this._iterate(trans, true, (cursor) => {
                keys.push(
                    toLogicalKey(this._ctx.resolved, cursor.key as IndexableType),
                );
            }).then(() => keys);
        });
    }

    uniqueKeys(): NexiePromise<IndexableType[]> {
        return this._unique().keys();
    }

    /**
     * This query, visiting each key once.
     *
     * A unique cursor compares physical keys. On a virtual index those are
     * whole compound arrays, so `[a+b]` queried by `a` still repeats `a` once
     * per `b`; equal logical keys are adjacent, so comparing with the previous
     * one is enough to drop the repeats.
     */
    private _unique(): Collection<T, TKey> {
        const clone = this.clone({ unique: true });
        const { resolved } = this._ctx;
        if (!resolved.isVirtual) return clone;

        clone._addAlgorithm(() => {
            let previous: IndexableType | undefined;
            return (cursor) => {
                const key = toLogicalKey(resolved, cursor.key as IndexableType);
                if (previous !== undefined && cmp(previous, key) === 0) {
                    return false;
                }
                previous = key;
                return true;
            };
        });
        return clone;
    }

    first(): NexiePromise<T | undefined> {
        return this.limit(1)
            .toArray()
            .then((values) => values[0]);
    }

    last(): NexiePromise<T | undefined> {
        return this.reverse().first();
    }

    firstKey(): NexiePromise<IndexableType | undefined> {
        return this.limit(1)
            .keys()
            .then((keys) => keys[0]);
    }

    lastKey(): NexiePromise<IndexableType | undefined> {
        return this.reverse().firstKey();
    }

    each(
        callback: (
            value: T,
            cursor: { key: IndexableType; primaryKey: TKey },
        ) => unknown,
    ): NexiePromise<void> {
        return this._read((trans) =>
            this._iterate(trans, false, (cursor) => {
                callback(this._mapValue(cursor.value), {
                    key: toLogicalKey(
                        this._ctx.resolved,
                        cursor.key as IndexableType,
                    ),
                    primaryKey: cursor.primaryKey as TKey,
                });
            }),
        );
    }

    eachKey(
        callback: (
            key: IndexableType,
            cursor: { key: IndexableType; primaryKey: TKey },
        ) => unknown,
    ): NexiePromise<void> {
        return this._read((trans) =>
            this._iterate(trans, true, (cursor) => {
                const key = toLogicalKey(
                    this._ctx.resolved,
                    cursor.key as IndexableType,
                );
                callback(key, { key, primaryKey: cursor.primaryKey as TKey });
            }),
        );
    }

    eachPrimaryKey(
        callback: (
            key: TKey,
            cursor: { key: IndexableType; primaryKey: TKey },
        ) => unknown,
    ): NexiePromise<void> {
        return this._read((trans) =>
            this._iterate(trans, true, (cursor) => {
                callback(cursor.primaryKey as TKey, {
                    key: toLogicalKey(
                        this._ctx.resolved,
                        cursor.key as IndexableType,
                    ),
                    primaryKey: cursor.primaryKey as TKey,
                });
            }),
        );
    }

    eachUniqueKey(
        callback: (
            key: IndexableType,
            cursor: { key: IndexableType; primaryKey: TKey },
        ) => unknown,
    ): NexiePromise<void> {
        return this._unique().eachKey(callback);
    }

    sortBy(keyPath: string): NexiePromise<T[]> {
        const descending = this._ctx.dir === 'prev';
        return this.toArray().then((values) =>
            values.sort((a, b) => {
                const left = getByKeyPath(a, keyPath);
                const right = getByKeyPath(b, keyPath);
                const result = cmp(left, right);
                return descending ? -result : result;
            }),
        );
    }

    // ------------------------------------------------------------- chaining

    /** At most `n` records. A second call can only narrow the first. */
    limit(n: number): Collection<T, TKey> {
        return this.clone({ limit: Math.min(this._ctx.limit, n) });
    }

    /**
     * Skip `n` records of the result so far. Calls add up, and what an earlier
     * `limit()` allowed shrinks with them: `limit(2).offset(1)` is the second
     * of two records, as in Dexie. Also as in Dexie, the order relative to a
     * filter matters: `offset(1).and(f)` skips a record `f` never sees.
     */
    offset(n: number): Collection<T, TKey> {
        if (!(n > 0)) return this.clone();

        const clone = this.clone({ limit: this._ctx.limit - n });
        if (!this._ctx.filterFactory) {
            clone._ctx.offset = this._ctx.offset + n;
            return clone;
        }
        clone._addFilter(() => {
            let left = n;
            return () => left-- <= 0;
        });
        return clone;
    }

    reverse(): Collection<T, TKey> {
        return this.clone({ dir: this._ctx.dir === 'next' ? 'prev' : 'next' });
    }

    /** Alias kept for symmetry with `reverse()`. */
    desc(): Collection<T, TKey> {
        return this.reverse();
    }

    filter(predicate: (value: T) => boolean): Collection<T, TKey> {
        const clone = this.clone();
        clone._addFilter(
            () => (cursor) => predicate(clone._mapValue(cursor.value) as T),
        );
        return clone;
    }

    and(predicate: (value: T) => boolean): Collection<T, TKey> {
        return this.filter(predicate);
    }

    until(
        predicate: (value: T) => boolean,
        includeStopEntry = false,
    ): Collection<T, TKey> {
        const clone = this.clone();
        clone._addFilter(() => (cursor, advance, stop) => {
            // Mapped like `filter()`'s predicate: with `mapToClass` installed
            // the caller wrote the predicate against instances of the class.
            if (predicate(clone._mapValue(cursor.value) as T)) {
                // Stop after this record, including it only if asked.
                advance(stop);
                return includeStopEntry;
            }
            return true;
        });
        return clone;
    }

    /**
     * Collapse duplicate records.
     *
     * Only a multiEntry index can yield the same record twice (once per array
     * element), so this is a no-op anywhere else -- matching Dexie.
     */
    distinct(): Collection<T, TKey> {
        const index = this._ctx.resolved.index;
        if (!index?.multi) return this.clone();

        const clone = this.clone();
        // An algorithm, not a filter: the seen-set is per ITERATION. Built
        // once at clone time it survived into the next read of the same
        // collection, which then found every record "already seen" -- a
        // `distinct()` collection read twice returned nothing the second time.
        clone._addAlgorithm(() => {
            const seen = new Set<string>();
            return (cursor) => {
                const id = keyToString(cursor.primaryKey);
                if (seen.has(id)) return false;
                seen.add(id);
                return true;
            };
        });
        return clone;
    }

    /** Union with another indexed query. */
    or(indexName: string): WhereClause<T, TKey> {
        return this._ctx.table._whereClause(
            indexName,
            this as unknown as Collection<any, any>,
        ) as unknown as WhereClause<T, TKey>;
    }

    // ------------------------------------------------------------ mutations

    modify(
        changes:
            | ((value: T, ctx: { value?: T | null }) => unknown)
            | UpdateSpec<T>,
    ): NexiePromise<number> {
        const applyChange =
            typeof changes === 'function'
                ? (changes as (value: T, ctx: { value?: T | null }) => unknown)
                : (value: T) => {
                      applyUpdateSpec(value, changes as Record<string, unknown>);
                  };

        return this._write((trans) => {
            const table = this._ctx.table;
            const { keyPath } = table.schema.primKey;
            const outbound = keyPath === null;

            const updates: unknown[] = [];
            const updateKeys: IndexableType[] = [];
            const deleteKeys: IndexableType[] = [];
            // Records whose primary key the callback changed. Written as they
            // are, they would leave the original behind under the old key.
            const moves: unknown[] = [];
            const movedFrom: IndexableType[] = [];
            const failures: unknown[] = [];
            const failedKeys: IndexableType[] = [];

            // Collected during the walk and written afterwards, rather than
            // updated through the cursor. Writing mid-walk would mutate the
            // very index being iterated, and going through core is what lets
            // the CRUD hooks observe these changes at all.
            return this._iterate(trans, false, (cursor) => {
                const primaryKey = cursor.primaryKey as IndexableType;
                const wrapper: { value?: T | null } = {
                    value: cursor.value,
                };

                try {
                    applyChange(wrapper.value as T, wrapper);
                } catch (error) {
                    failures.push(error);
                    failedKeys.push(primaryKey);
                    return;
                }

                // A callback that nulls out ctx.value -- or `delete`s it, the
                // idiom Dexie documents -- asks for the record to be removed;
                // this is how `delete()` is expressed.
                if (wrapper.value === null || wrapper.value === undefined) {
                    deleteKeys.push(primaryKey);
                    return;
                }

                const newKey = outbound
                    ? primaryKey
                    : getByKeyPath(wrapper.value, keyPath);
                if (isValidKey(newKey) && cmp(newKey, primaryKey) === 0) {
                    updates.push(wrapper.value);
                    updateKeys.push(primaryKey);
                } else {
                    moves.push(wrapper.value);
                    movedFrom.push(primaryKey);
                }
            })
                .then(() => {
                    // Written in chunks rather than as one enormous request.
                    // The walk still collects first -- writing through the
                    // cursor would mutate the very index being iterated -- but
                    // a single mutation carrying fifty thousand records is a
                    // long stall in the engine, and on failure leaves a
                    // ModifyError whose per-record failures are all the caller
                    // has to work with.
                    const chunk =
                        this.db._options.modifyChunkSize ??
                        DEFAULT_MODIFY_CHUNK_SIZE;

                    const operations: NexiePromise<{
                        numFailures: number;
                        failures: Record<number, unknown>;
                        keys: readonly IndexableType[];
                    }>[] = [];

                    for (let at = 0; at < updates.length; at += chunk) {
                        const slice = updates.slice(at, at + chunk);
                        const keys = updateKeys.slice(at, at + chunk);
                        operations.push(
                            table.core.mutate({
                                type: 'put',
                                trans,
                                values: slice,
                                ...(outbound ? { keys } : {}),
                            }).then((response) => ({ ...response, keys })),
                        );
                    }

                    for (let at = 0; at < deleteKeys.length; at += chunk) {
                        const keys = deleteKeys.slice(at, at + chunk);
                        operations.push(
                            table.core
                                .mutate({ type: 'delete', trans, keys })
                                .then((response) => ({ ...response, keys })),
                        );
                    }

                    // `add`, so a move never overwrites the record already at
                    // the new key; and the original goes only once its copy is
                    // in, so a move that fails loses nothing.
                    for (let at = 0; at < moves.length; at += chunk) {
                        const keys = movedFrom.slice(at, at + chunk);
                        operations.push(
                            table.core
                                .mutate({
                                    type: 'add',
                                    trans,
                                    values: moves.slice(at, at + chunk),
                                })
                                .then((added) => {
                                    const done = keys.filter(
                                        (_key, index) => !(index in added.failures),
                                    );
                                    const response = { ...added, keys };
                                    if (done.length === 0) return response;
                                    return table.core
                                        .mutate({ type: 'delete', trans, keys: done })
                                        .then(() => response);
                                }),
                        );
                    }

                    return NexiePromise.all(operations);
                })
                .then((responses) => {
                    let attempted =
                        updates.length + deleteKeys.length + moves.length;
                    for (const response of responses) {
                        for (const index of Object.keys(response.failures)) {
                            failures.push(response.failures[Number(index)]);
                            failedKeys.push(response.keys[Number(index)]!);
                        }
                        attempted -= response.numFailures;
                    }

                    if (failures.length > 0) {
                        const error = new ModifyError(
                            `${table.name}.modify(): ${failures.length} of ${failures.length + attempted} operations failed`,
                        ) as InstanceType<typeof ModifyError> & {
                            failures: unknown[];
                            failedKeys: IndexableType[];
                            successCount: number;
                        };
                        error.failures = failures;
                        error.failedKeys = failedKeys;
                        error.successCount = attempted;
                        throw error;
                    }

                    return attempted;
                });
        });
    }

    delete(): NexiePromise<number> {
        const ctx = this._ctx;

        // A plain range over the primary key can be deleted wholesale, which
        // avoids walking a cursor over every record. The count has to be taken
        // first, since the promise still resolves the number deleted.
        //
        // Not available once a `deleting` hook is subscribed: that hook is
        // handed the record being removed, and a range delete never reads one.
        const hooks = (ctx.table.schema as { hooks?: { deleting: { hasSubscribers: boolean } } })
            .hooks;
        const canRangeDelete = !hooks?.deleting.hasSubscribers;

        if (
            canRangeDelete &&
            this._isPlain() &&
            ctx.resolved.isPrimaryKey &&
            ctx.offset === 0 &&
            ctx.limit === Infinity
        ) {
            return this._write((trans) => {
                const core = ctx.table.core;
                return core
                    .count({ trans, index: null, range: ctx.range })
                    .then((total) =>
                        core
                            .mutate({
                                type: 'deleteRange',
                                trans,
                                range: ctx.range,
                            })
                            .then(() => total),
                    );
            });
        }

        return this.modify((_value, context) => {
            context.value = null;
        });
    }
}
