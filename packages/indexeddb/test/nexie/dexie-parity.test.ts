import { describe as suite, it as test } from 'node:test';
import { assert } from 'chai';

import { freshName, Nexie } from './utils.ts';
// After utils.ts, which installs the IndexedDB globals Dexie reads on import.
import { Dexie } from 'dexie';

/**
 * Every scenario runs twice, on Nexie and on Dexie, over the same IndexedDB
 * implementation, and has to give the same answer. Where the two are meant to
 * differ, the difference belongs in the README's "Differences from Dexie" and
 * the test belongs in another file.
 *
 * `any` throughout: the two libraries' types are not interchangeable, and the
 * point is that one piece of code runs on both.
 */
type Lib = any;
type Scenario = (lib: Lib, name: string) => Promise<unknown>;

const TIME_LIMIT_MS = 5000;

async function outcome(lib: Lib, scenario: Scenario): Promise<unknown> {
    const name = freshName('parity');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise((resolve) => {
        timer = setTimeout(() => resolve('TIMED OUT'), TIME_LIMIT_MS);
    });
    const run = (async () => scenario(lib, name))().catch(
        (error: any) => `rejected: ${error?.name}`,
    );
    const result = await Promise.race([run, timeout]);
    clearTimeout(timer);
    return result;
}

function same(title: string, scenario: Scenario, expected?: unknown): void {
    test(title, async () => {
        const dexie = await outcome(Dexie, scenario);
        const nexie = await outcome(Nexie, scenario);
        assert.deepEqual(nexie, dexie, 'Nexie differs from Dexie');
        // Pins the answer too, so a scenario that fails the same way on both
        // sides cannot pass for agreement.
        if (expected !== undefined) assert.deepEqual(nexie, expected);
    });
}

/** Three people, opened up front so scopes start synchronously. */
async function people(lib: Lib, name: string, stores = 'id, name, age, *tags') {
    const db = new lib(name);
    db.version(1).stores({ people: stores });
    await db.open();
    await db.people.bulkAdd([
        { id: 1, name: 'Ann', age: 1, tags: ['x', 'y'] },
        { id: 2, name: 'Bob', age: 2, tags: ['x'] },
        { id: 3, name: 'Cid', age: 3, tags: ['y'] },
    ]);
    return db;
}

/** The same data, in a database that nothing has opened yet. */
async function lazily(lib: Lib, name: string, stores = 'id, name, age, *tags') {
    (await people(lib, name, stores)).close();
    const db = new lib(name);
    db.version(1).stores({ people: stores });
    return db;
}

const ids = async (db: any) => db.people.toCollection().primaryKeys();
const caught = (error: any) => `rejected: ${error?.name}`;

/** Upgrade from version 1 data `rows` through `versions`, then report. */
async function upgraded(
    lib: Lib,
    name: string,
    versions: [number, Record<string, string | null>, ((trans: any) => unknown)?][],
    report: (db: any) => Promise<unknown>,
) {
    const old = new lib(name);
    old.version(1).stores({ people: 'id' });
    await old.open();
    await old.people.bulkAdd([{ id: 1 }, { id: 2 }]);
    old.close();

    const db = new lib(name);
    db.version(1).stores({ people: 'id' });
    for (const [version, stores, upgrader] of versions) {
        const declared = db.version(version).stores(stores);
        if (upgrader) declared.upgrade(upgrader);
    }
    const opened = await db.open().then(() => 'opened', caught);
    db.close();

    // What is really on disk, whatever open() said.
    const plain = new lib(name);
    await plain.open();
    const result = {
        opened,
        version: plain.verno,
        tables: plain.tables.map((table: any) => table.name).sort(),
        data: await report(plain).catch(caught),
    };
    plain.close();
    return result;
}

suite('Dexie parity', () => {
    suite('queries that match nothing', () => {
        for (const [label, empty] of [
            ['anyOf([])', (t: any) => t.where('id').anyOf([])],
            ['between(2, 1)', (t: any) => t.where('id').between(2, 1)],
            ['inAnyRange([])', (t: any) => t.where('id').inAnyRange([])],
            ['startsWithAnyOf([])', (t: any) => t.where('name').startsWithAnyOf([])],
            ['anyOfIgnoreCase([])', (t: any) => t.where('name').anyOfIgnoreCase([])],
        ] as const) {
            same(`${label}.limit(2).delete()`, async (lib, name) => {
                const db = await people(lib, name);
                return [await empty(db.people).limit(2).delete(), await ids(db)];
            }, [0, [1, 2, 3]]);

            same(`${label}: every terminal method`, async (lib, name) => {
                const db = await people(lib, name);
                const q = () => empty(db.people);
                let seen = 0;
                await q().limit(5).each(() => seen++);
                return [
                    await q().limit(5).toArray(),
                    await q().limit(5).count(),
                    await q().limit(5).keys(),
                    await q().limit(5).primaryKeys(),
                    await q().uniqueKeys(),
                    (await q().first()) ?? null,
                    (await q().last()) ?? null,
                    (await q().firstKey()) ?? null,
                    (await q().lastKey()) ?? null,
                    await q().sortBy('age'),
                    await q().modify({ age: 9 }),
                    seen,
                ];
            });

            same(`${label}.or('age').equals(2).delete()`, async (lib, name) => {
                const db = await people(lib, name);
                return [
                    await empty(db.people).or('age').equals(2).delete(),
                    await ids(db),
                ];
            }, [1, [1, 3]]);

            same(`where('age').equals(2).or(${label})`, async (lib, name) => {
                const db = await people(lib, name);
                const left = db.people.where('age').equals(2);
                const joined = label.startsWith('anyOf([')
                    ? left.or('id').anyOf([])
                    : left.or('id').between(9, 1);
                return joined.primaryKeys();
            }, [2]);
        }

        same('an unindexed first branch rejects', async (lib, name) => {
            const db = await people(lib, name);
            const result = await db.people
                .where('nope').equals(1).or('age').equals(2)
                .delete().catch(caught);
            return [result, await ids(db)];
        }, ['rejected: SchemaError', [1, 2, 3]]);
    });

    suite('or() with and()', () => {
        same('and() after or() filters both branches', async (lib, name) => {
            const db = await people(lib, name);
            const q = db.people.where('age').equals(1).or('age').equals(2)
                .and((p: any) => p.name === 'Bob');
            return [await q.delete(), await ids(db)];
        }, [1, [1, 3]]);

        same('and() before or() filters what Dexie filters', async (lib, name) => {
            const db = await people(lib, name);
            return db.people.where('age').equals(1).and((p: any) => p.name === 'Bob')
                .or('age').equals(3).primaryKeys();
        });

        same('and() on three branches', async (lib, name) => {
            const db = await people(lib, name);
            return db.people.where('age').equals(1).or('age').equals(2).or('age').equals(3)
                .and((p: any) => p.id !== 2).primaryKeys();
        });
    });

    // Whether a scope starts at once or after the database has opened takes
    // different paths, and each has had bugs the other did not show.
    for (const [title, opened] of [['open', people], ['opened on first use', lazily]] as const) {
        suite(`transactions, database ${title}`, () => {
            same('parallel updates of one record both land', async (lib, name) => {
                const db = await opened(lib, name);
                await db.transaction('rw', db.people, () =>
                    lib.Promise.all([
                        db.people.update(1, { a: 1 }),
                        db.people.update(1, { b: 1 }),
                        db.people.update(1, { c: 1 }),
                    ]),
                );
                const { a, b, c } = await db.people.get(1);
                return [a, b, c];
            }, [1, 1, 1]);

            same('parallel modify and put', async (lib, name) => {
                const db = await opened(lib, name);
                await db.transaction('rw', db.people, async () => {
                    const first = db.people.where('id').above(0).modify((p: any) => { p.age += 10; });
                    const second = db.people.where('id').above(0).modify((p: any) => { p.age += 100; });
                    await first;
                    await second;
                });
                return (await db.people.toArray()).map((p: any) => p.age);
            }, [111, 112, 113]);

            same('a caught failure in a nested scope aborts everything', async (lib, name) => {
                const db = await opened(lib, name);
                const result = await db.transaction('rw', db.people, async () => {
                    await db.people.add({ id: 10 });
                    await db.transaction('rw', db.people, async () => {
                        await db.people.add({ id: 11 });
                        throw new Error('inner');
                    }).catch(() => {});
                    return 'done';
                }).catch(() => 'rejected');
                return [result, await ids(db)];
            }, ['rejected', [1, 2, 3]]);

            same('parallel nested scopes do not overwrite each other', async (lib, name) => {
                const db = await opened(lib, name);
                const bump = () => db.transaction('rw', db.people, async () => {
                    const row = await db.people.get(1);
                    await db.people.put({ ...row, age: row.age + 1 });
                });
                await db.transaction('rw', db.people, () => lib.Promise.all([bump(), bump(), bump()]));
                return (await db.people.get(1)).age;
            }, 4);

            same('upsert and update side by side', async (lib, name) => {
                const db = await opened(lib, name);
                await db.transaction('rw', db.people, async () => {
                    const a = db.people.upsert(1, { a: 1 });
                    const b = db.people.update(1, { b: 1 });
                    const c = db.people.bulkUpdate([{ key: 1, changes: { c: 1 } }]);
                    await a; await b; await c;
                });
                const { a, b, c } = await db.people.get(1);
                return [a, b, c];
            }, [1, 1, 1]);
        });
    }

    suite('upgrades', () => {
        const noReport = async () => null;

        same('an async upgrader that throws fails the open', (lib, name) =>
            upgraded(lib, name, [[2, {}, async (trans) => {
                await trans.table('people').count();
                throw new Error('no');
            }]], noReport));

        same('an async upgrader that throws at once fails the open', (lib, name) =>
            upgraded(lib, name, [[2, {}, async () => {
                throw new Error('no');
            }]], noReport));

        same('two versions, the first upgrader writing', (lib, name) =>
            upgraded(lib, name, [
                [2, {}, (trans) => trans.table('people').add({ id: 3 })],
                [3, { extra: 'id' }],
            ], (db) => db.table('people').toCollection().primaryKeys()));

        same('two versions, both upgraders writing', (lib, name) =>
            upgraded(lib, name, [
                [2, {}, async (trans) => { await trans.table('people').add({ id: 3 }); }],
                [3, { extra: 'id' }, async (trans) => {
                    const all = await trans.table('people').toArray();
                    await trans.table('extra').bulkAdd(all);
                }],
            ], (db) => db.table('extra').toCollection().primaryKeys()));

        same('drop a table and create it again with another key', (lib, name) =>
            upgraded(lib, name, [
                [2, { people: null, copy: 'id' }, async (trans) => {
                    await trans.table('copy').bulkAdd(await trans.table('people').toArray());
                }],
                [3, { people: '++n' }, async (trans) => {
                    const all = await trans.table('copy').toArray();
                    await trans.table('people').bulkAdd(all);
                }],
            ], (db) => db.table('people').toArray()));

        same('copy a table, then drop it, in one version', (lib, name) =>
            upgraded(lib, name, [
                [2, { people: null, persons: 'id' }, async (trans) => {
                    const all = await trans.table('people').toArray();
                    await trans.table('persons').bulkAdd(all);
                }],
            ], (db) => db.table('persons').toCollection().primaryKeys()));

        same('copy a table, then drop it in the next version', (lib, name) =>
            upgraded(lib, name, [
                [2, { persons: 'id' }, async (trans) => {
                    const all = await trans.table('people').toArray();
                    await trans.table('persons').bulkAdd(all);
                }],
                [3, { people: null }],
            ], (db) => db.table('persons').toCollection().primaryKeys()));
    });

    suite('primary keys', () => {
        same("where('id') works on a simple primary key", async (lib, name) => {
            const db = await people(lib, name);
            return db.people.where('id').above(1).primaryKeys();
        }, [2, 3]);

        same("orderBy('id') works on a simple primary key", async (lib, name) => {
            const db = await people(lib, name);
            return db.people.orderBy('id').reverse().primaryKeys();
        }, [3, 2, 1]);

        same('update() that changes the key', async (lib, name) => {
            const db = await people(lib, name);
            const result = await db.people.update(1, { id: 5 }).catch(caught);
            return [result, await ids(db)];
        });

        same('modify() that changes the key', async (lib, name) => {
            const db = await people(lib, name);
            const result = await db.people.where('id').equals(1)
                .modify((p: any) => { p.id = 5; }).catch(caught);
            return [result, await ids(db)];
        });

        same('modify() that changes the key onto another record', async (lib, name) => {
            const db = await people(lib, name);
            const result = await db.people.where('id').equals(1)
                .modify({ id: 2 }).catch(() => 'rejected');
            return [result, await ids(db), (await db.people.get(2)).name];
        }, ['rejected', [1, 2, 3], 'Bob']);

        same('modify() that moves every key', async (lib, name) => {
            const db = await people(lib, name);
            const result = await db.people.toCollection()
                .modify((p: any) => { p.id += 10; });
            return [result, await ids(db)];
        }, [3, [11, 12, 13]]);
    });

    suite('bulk errors', () => {
        same('bulkUpdate reports failures', async (lib, name) => {
            const db = await people(lib, name, 'id, &name');
            const result = await db.people.bulkUpdate([
                { key: 1, changes: { name: 'Bob' } },
                { key: 3, changes: { name: 'New' } },
            ]).catch((e: any) => [e.name, e.failures.length, Object.keys(e.failuresByPos)]);
            return [result, (await db.people.toArray()).map((p: any) => p.name)];
        });
    });

    suite('bulkUpdate and the primary key', () => {
        const update = (stores: string, key: unknown, changes: object) => async (lib: Lib, name: string) => {
            const db = await people(lib, name, stores);
            const result = await db.people.bulkUpdate([{ key, changes }]).catch(caught);
            return [result, (await db.people.toArray()).map((p: any) => p.name)];
        };

        same('repeating the key is allowed', update('id', 1, { id: 1, name: 'New' }), [1, ['New', 'Bob', 'Cid']]);
        same('changing it is not', update('id', 1, { id: 9, name: 'New' }));
        same('repeating part of a compound key', update('[id+age]', [1, 1], { age: 1, name: 'New' }));
    });

    suite('lifecycle', () => {
        same('a query after close() during open()', async (lib, name) => {
            const db = new lib(name);
            db.version(1).stores({ people: 'id' });
            const opening = db.open().then(() => 'opened', caught);
            db.close();
            return [await opening, db.isOpen()];
        });
    });

    suite('hooks', () => {
        same('updating with a dotted property name', async (lib, name) => {
            const db = await people(lib, name);
            await db.people.put({ id: 1, 'a.b': 1 });
            db.people.hook('updating', () => undefined);
            await db.people.put({ id: 1, 'a.b': 2 });
            return db.people.get(1);
        });

        same('creating returns a key on an outbound table', async (lib, name) => {
            const db = new lib(name);
            db.version(1).stores({ people: '' });
            await db.open();
            db.people.hook('creating', () => 77);
            await db.people.add({ v: 1 });
            return db.people.get(77);
        });

        same('bulkPut mixing keyed and keyless rows', async (lib, name) => {
            const db = new lib(name);
            db.version(1).stores({ people: '++id' });
            await db.open();
            await db.people.add({ id: 1, v: 0 });
            db.people.hook('updating', () => undefined);
            await db.people.bulkPut([{ id: 1, v: 1 }, { v: 2 }]);
            return db.people.toArray();
        });

        same('clear() fires deleting', async (lib, name) => {
            const db = await people(lib, name);
            const seen: unknown[] = [];
            db.people.hook('deleting', (key: unknown) => { seen.push(key); });
            await db.people.clear();
            return [seen.sort(), await db.people.count()];
        }, [[1, 2, 3], 0]);

        same('naming an event without a subscriber gives the event', async (lib, name) => {
            const db = await people(lib, name);
            const hook = (value: any) => ({ ...value, hooked: true });
            db.people.hook('reading', hook);
            db.people.hook('reading').unsubscribe(hook);
            db.on('versionchange').unsubscribe(() => {});
            await db.people.add({ id: 4 });
            return [(await db.people.get(1)).hooked ?? null, db.on('ready') === db.on.ready];
        }, [null, true]);

        same('an unsubscribed reading hook stops', async (lib, name) => {
            const db = await people(lib, name);
            const hook = (value: any) => ({ ...value, hooked: true });
            db.people.hook('reading', hook);
            db.people.hook.reading.unsubscribe(hook);
            const row = await db.people.get(1);
            const [first] = await db.people.toArray();
            return [row.hooked ?? null, first.hooked ?? null];
        }, [null, null]);
    });

    suite('smaller query behaviour', () => {
        for (const criteria of [{ name: 'Ann', tags: 'x' }, { tags: 'x', name: 'Ann' }]) {
            same(`where(${JSON.stringify(criteria)}) with a multiEntry index`, async (lib, name) => {
                const db = await people(lib, name);
                return db.people.where(criteria).primaryKeys();
            });
        }

        same('uniqueKeys() on a compound prefix', async (lib, name) => {
            const db = await people(lib, name, 'id, [kind+n]');
            await db.people.bulkPut([
                { id: 11, kind: 'a', n: 1 },
                { id: 12, kind: 'a', n: 2 },
                { id: 13, kind: 'b', n: 1 },
            ]);
            return db.people.orderBy('kind').uniqueKeys();
        }, ['a', 'b']);

        same('limit() and offset() combine', async (lib, name) => {
            const db = await people(lib, name);
            const all = () => db.people.toCollection();
            return [
                await all().limit(2).limit(5).primaryKeys(),
                await all().limit(5).limit(1).primaryKeys(),
                await all().offset(1).offset(1).primaryKeys(),
                await all().limit(2).offset(1).primaryKeys(),
                await all().offset(1).limit(1).primaryKeys(),
            ];
        });

        same('an older declared version opens a newer database', async (lib, name) => {
            const newer = new lib(name);
            newer.version(2).stores({ people: 'id' });
            await newer.open();
            await newer.people.add({ id: 1 });
            newer.close();
            const older = new lib(name);
            older.version(1).stores({ people: 'id' });
            await older.open();
            const result = await older.people.count();
            older.close();
            return result;
        });
    });
});
