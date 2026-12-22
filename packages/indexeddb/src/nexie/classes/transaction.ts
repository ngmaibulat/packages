import { exceptions } from '../errors/errors.ts';
import { Events, type NexieEventSet } from '../functions/events.ts';
import { NexiePromise } from '../zone/nexie-promise.ts';
import { getZone, newZone, runInZone, type Zone } from '../zone/zone.ts';
import type { Nexie } from './nexie.ts';
import type { Table } from './table.ts';
import type { ParsedMode, TransactionMode } from '../types/transaction.ts';

const ReadOnlyError = exceptions['ReadOnly']!;
const NotFoundError = exceptions['NotFound']!;
const InvalidArgumentError = exceptions['InvalidArgument']!;
const TransactionInactiveError = exceptions['TransactionInactive']!;
const AbortError = exceptions['Abort']!;

type BlockedFunc = [fn: () => void, zone: Zone];

interface WriteLock {
    /** The zone of the operation holding it; null until that has started. */
    owner: Zone | null;
    released: boolean;
}

/** Decompose a mode string into its IDB mode plus the `!` / `?` modifiers. */
export function parseMode(mode: TransactionMode): ParsedMode {
    const forceNew = mode.endsWith('!');
    const lenient = mode.endsWith('?');
    const base = forceNew || lenient ? mode.slice(0, -1) : mode;

    if (base === 'r' || base === 'readonly') {
        return { idbMode: 'readonly', forceNew, lenient };
    }
    if (base === 'rw' || base === 'readwrite') {
        return { idbMode: 'readwrite', forceNew, lenient };
    }
    throw new InvalidArgumentError(`Invalid transaction mode: ${mode}`);
}

export class Transaction {
    readonly db: Nexie;
    readonly mode: IDBTransactionMode;
    storeNames: string[];
    readonly parent: Transaction | undefined;

    /**
     * `trans.on('complete' | 'error' | 'abort', fn)`. `complete` fires with
     * no arguments once the transaction has committed, `error` with the reason
     * when it has failed, `abort` with the IDB event when the underlying
     * transaction aborted -- the same three Dexie has.
     */
    readonly on: NexieEventSet;

    /** True while the underlying IDB transaction can still accept requests. */
    active = false;
    /** Set by `enterTransactionScope`; drives the PrematureCommit check. */
    explicit = false;

    /** The zone an explicit scope's body runs in, and whether it has finished. */
    _scopeZone: Zone | undefined;
    _bodyDone = false;

    /**
     * True when the scope's body is suspended on something outside this engine
     * — a `fetch`, a `setTimeout`, any native promise.
     *
     * The signal is the scope zone's own work counter: zero pending means every
     * promise WE created has settled, and a body that has not finished by then
     * is waiting on something we cannot see. The zone is gone for whatever it
     * does next, and the next table call would otherwise open a second
     * transaction with no error at all — which is what `ForeignAwaitError`
     * exists to say out loud.
     *
     * Deliberately not conditioned on `active`. By the time the body comes back
     * from a foreign await, IndexedDB has usually committed the transaction
     * already — that is the damage, not a reason to stop reporting it.
     *
     * Computed on demand rather than latched by a listener on `follow`. A
     * listener would be one more job in the drain arming one more echo with no
     * native resume job to pair with, and the echo FIFO is only correct while
     * that pairing stays 1:1 — it leaked a nested scope's zone into the
     * caller's continuation, which the transaction suite caught.
     */
    get _zoneLost(): boolean {
        return (
            this.explicit &&
            !this._bodyDone &&
            this._scopeZone !== undefined &&
            this._scopeZone.pending === 0
        );
    }

    idbtrans!: IDBTransaction;

    /** Settles when the transaction commits, rejects when it aborts. */
    readonly _completion: NexiePromise<void>;
    private _resolveCompletion!: () => void;
    private _rejectCompletion!: (reason?: unknown) => void;
    private _completionSettled = false;
    /**
     * Why the transaction ended, when it ended badly.
     *
     * Kept so the scope can report the real cause -- an explicit `abort()`, or a
     * ConstraintError that aborted the transaction -- rather than the generic
     * PrematureCommitError it would otherwise infer from `active === false`.
     */
    _completionError: unknown = null;

    /**
     * Write locks held right now, innermost last. Root transaction only: every
     * sub-transaction writes through the same IDB transaction.
     *
     * Each lock belongs to one operation, identified by the zone that operation
     * runs in. It used to belong to the zone that *called* it, and two updates
     * started side by side in one scope share that zone -- so neither waited
     * for the other, both read the old record, and the second write erased the
     * first.
     */
    private _locks: WriteLock[] = [];
    private _blockedFuncs: BlockedFunc[] = [];

    _memoizedTables = new Map<string, Table>();

    /**
     * What this transaction has written, accumulated by the observability
     * middleware and published on commit -- never before, so an aborted
     * transaction notifies nobody. Lives on the root transaction, since that is
     * the one whose commit is real.
     *
     * Typed structurally to keep the live-query graph out of this module; it is
     * always an ObservabilitySet.
     */
    _mutatedParts: Record<string, unknown> | undefined;

    /** How many `waitFor` calls are holding the transaction open right now. */
    private _outstandingWaits = 0;
    /** Continuations to deliver from the next spin of the keep-alive request. */
    private _waitingQueue: (() => void)[] = [];

    constructor(
        db: Nexie,
        mode: IDBTransactionMode,
        storeNames: string[],
        parent?: Transaction,
    ) {
        this.db = db;
        this.mode = mode;
        this.storeNames = storeNames;
        this.parent = parent;

        this.on = Events(this);
        this.on.addEventType('complete');
        this.on.addEventType('error');
        this.on.addEventType('abort');

        const { promise, resolve, reject } = NexiePromise.withResolvers<void>();
        this._completion = promise;
        this._resolveCompletion = resolve;
        this._rejectCompletion = reject;

        // Nothing may observe this as an unhandled rejection: the scope's own
        // promise is what surfaces the failure to the caller.
        void this._completion.catch(() => {});

        // `trans.friends` resolves to a transaction-bound table. Defined per
        // instance rather than on the prototype, so two databases with a
        // same-named table cannot shadow each other.
        for (const storeName of storeNames) this._defineTable(storeName);
    }

    private _defineTable(storeName: string): void {
        if (storeName in this) return;
        Object.defineProperty(this, storeName, {
            get: () => this.table(storeName),
            configurable: true,
        });
    }

    /** Extend an upgrade transaction to a table its schema no longer has. */
    _addStore(storeName: string): void {
        if (this.storeNames.includes(storeName)) return;
        this.storeNames = [...this.storeNames, storeName];
        this._defineTable(storeName);
    }

    /** Open the underlying IDB transaction, or adopt the parent's. */
    create(idbtrans?: IDBTransaction): this {
        if (this.parent) {
            // A sub-transaction rides on its parent's IDB transaction, so the
            // two commit atomically.
            this.idbtrans = this.parent.idbtrans;
            this.active = true;
            return this;
        }

        const durability = this.db._options.chromeTransactionDurability;
        const idb =
            idbtrans ??
            // The options bag is passed only when asked for: engines that do
            // not know `durability` are required to ignore unknown members, but
            // older ones predate the third argument entirely.
            (durability
                ? this.db.idbdb!.transaction(this.storeNames, this.mode, {
                      durability,
                  })
                : this.db.idbdb!.transaction(this.storeNames, this.mode));

        this.idbtrans = idb;
        this.active = true;

        idb.oncomplete = () => {
            this.active = false;
            this._settleCompletion(null);
        };
        idb.onabort = (event) => {
            this.active = false;
            this._settleCompletion(
                idb.error ?? new AbortError('Transaction aborted'),
            );
            this.on['abort']!.fire(event);
        };
        idb.onerror = (event) => {
            // The failing request already rejected its own promise. Swallow the
            // event here so `onabort` is the single place that decides why the
            // transaction ended.
            event.preventDefault();
        };

        return this;
    }

    private _settleCompletion(error: unknown): void {
        if (this._completionSettled) return;
        this._completionSettled = true;
        if (error === null) {
            this._resolveCompletion();
            this.on['complete']!.fire();
        } else {
            this._completionError = error;
            this._rejectCompletion(error);
            this.on['error']!.fire(error);
        }
    }

    /** Used by a sub-transaction's scope to report success to its parent. */
    _resolve(): void {
        if (this.parent) this._settleCompletion(null);
    }

    _reject(error: unknown): void {
        this._settleCompletion(error);
        if (this.parent) {
            // Everything shares one IDB transaction, so this scope's writes
            // cannot be taken back on their own. Failing the parent as well is
            // what stops a caller who catches the error from committing half of
            // them.
            this.active = false;
            this.parent._reject(error);
            return;
        }
        if (this.active) {
            this.active = false;
            try {
                this.idbtrans.abort();
            } catch {
                // Already finished; the completion is settled either way.
            }
        }
    }

    _root(): Transaction {
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        let transaction: Transaction = this;
        while (transaction.parent) transaction = transaction.parent;
        return transaction;
    }

    // ---------------------------------------------------------------- locking

    private _lock(): WriteLock {
        const lock: WriteLock = { owner: null, released: false };
        this._locks.push(lock);
        return lock;
    }

    private _unlock(lock: WriteLock): void {
        lock.released = true;
        // An inner lock can outlive the outer one, when the outer operation
        // started it without waiting for it.
        while (this._locks.at(-1)?.released) this._locks.pop();

        // Oldest first, and from the top again after each: whatever runs may
        // take the lock itself.
        for (;;) {
            const at = this._blockedFuncs.findIndex(
                ([, zone]) => !this._locked(zone),
            );
            if (at === -1) return;
            const [[fn, zone]] = this._blockedFuncs.splice(at, 1) as [BlockedFunc];
            runInZone(zone, fn);
        }
    }

    private _locked(caller: Zone): boolean {
        const lock = this._locks.at(-1);
        if (!lock) return false;
        // The lock holder itself, and anything nested inside it, may proceed.
        for (let zone: Zone | null = caller; zone; zone = zone.parent) {
            if (zone === lock.owner) return false;
        }
        return true;
    }

    // ------------------------------------------------------------- operations

    /**
     * Run `fn` against this transaction, queueing behind the write lock if one
     * is held by another logical caller.
     */
    _promise<R>(
        mode: IDBTransactionMode,
        fn: () => R | PromiseLike<R>,
        bWriteLock?: boolean,
    ): NexiePromise<R> {
        if (mode === 'readwrite' && this.mode !== 'readwrite') {
            return NexiePromise.reject(
                new ReadOnlyError(
                    `Transaction is readonly (tables: ${this.storeNames.join(', ')})`,
                ),
            );
        }

        const root = this._root();

        if (!this.active || !root.active) {
            return NexiePromise.reject(new TransactionInactiveError());
        }

        const zone = getZone();

        if (root._locked(zone)) {
            return new NexiePromise<R>((resolve, reject) => {
                root._blockedFuncs.push([
                    () => {
                        this._promise(mode, fn, bWriteLock).then(resolve, reject);
                    },
                    zone,
                ]);
            });
        }

        if (!bWriteLock) {
            try {
                return NexiePromise.resolve(fn());
            } catch (error) {
                return NexiePromise.reject(error);
            }
        }

        // Taken now, so that whatever the caller starts next queues behind it;
        // entered one hop later, on the virtual queue. Entering a zone straight
        // from the caller's code would hand that zone to whichever native job
        // the caller had already queued -- see `enterTransactionScope`.
        const lock = root._lock();
        return NexiePromise.resolve()
            .then(() => {
                if (!root.active) throw new TransactionInactiveError();
                return newZone(
                    () => {
                        lock.owner = getZone();
                        return fn();
                    },
                    { trans: zone.trans, transless: zone.transless },
                );
            })
            .finally(() => root._unlock(lock));
    }

    /**
     * Keep the transaction alive across a foreign await.
     *
     * IndexedDB commits a transaction as soon as the event loop returns with no
     * pending request, so waiting on anything that yields to a task would
     * normally kill it. The fix is to keep issuing a request that never matches
     * anything -- `get(-Infinity)` -- and re-arm it from its own success
     * handler, so there is always one in flight.
     *
     * Two details are load-bearing: the spin stops the instant the awaited
     * promise settles (otherwise the transaction could never commit), and the
     * result is delivered from the spin callback, so the continuation runs
     * inside a live IDB event turn rather than a bare microtask.
     */
    waitFor<T>(promise: PromiseLike<T> | T): NexiePromise<T> {
        const root = this._root();
        const awaited = NexiePromise.resolve(promise);

        // Counted, not flagged: several waits can overlap, and the spin must
        // outlive the LAST of them. An earlier version tracked "the" wait as a
        // single promise and cleared it from whichever wait settled first --
        // which stopped the spin while another wait was still outstanding, and
        // that wait's continuation then sat in the queue forever.
        if (root._outstandingWaits++ === 0) {
            const store = root.idbtrans.objectStore(root.storeNames[0]!);
            const spin = (): void => {
                while (root._waitingQueue.length > 0) {
                    root._waitingQueue.shift()!();
                }
                if (root._outstandingWaits > 0) {
                    store.get(-Infinity).onsuccess = spin;
                }
            };
            spin();
        }

        return new NexiePromise<T>((resolve, reject) => {
            awaited
                .then(
                    (value) => root._waitingQueue.push(() => resolve(value)),
                    (error) => root._waitingQueue.push(() => reject(error)),
                )
                .finally(() => {
                    root._outstandingWaits--;
                });
        });
    }

    // ----------------------------------------------------------------- public

    abort(): void {
        if (this.active) {
            this.active = false;
            try {
                this.idbtrans.abort();
            } catch {
                // Already finished.
            }
            this._settleCompletion(new AbortError('Transaction aborted'));
        }
    }

    /** Transaction-bound tables, memoized so `trans.friends` is stable. */
    table<T = any, TKey = any, TInsertType = T>(
        tableName: string,
    ): Table<T, TKey, TInsertType> {
        const memoized = this._memoizedTables.get(tableName);
        if (memoized) return memoized as Table<T, TKey, TInsertType>;

        if (!this.storeNames.includes(tableName)) {
            throw new NotFoundError(
                `Table ${tableName} not part of transaction`,
            );
        }

        const table = this.db._createTable(tableName, this);
        this._memoizedTables.set(tableName, table);
        return table as Table<T, TKey, TInsertType>;
    }
}
