import { describe as suite, it as test } from 'node:test';
import { assert } from 'chai';

import { dispose, freshName, friendsDb, Nexie } from './utils.ts';
import { liveQuery } from '../../src/nexie/live-query/live-query.ts';

/**
 * Bugs found by the December 2026 audit that a comparison with Dexie does not
 * cover: Dexie behaves differently on purpose, or the scenario needs more
 * control than a shared script allows. The rest are in dexie-parity.test.ts.
 */

const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));
const settled = (promise: PromiseLike<unknown>) =>
    promise.then(
        () => 'opened',
        (error: any) => error.name as string,
    );

/** Fails rather than hangs; the bugs here include endless loops. */
function within<T>(promise: PromiseLike<T>, ms = 1000): Promise<T> {
    return Promise.race([
        promise,
        tick(ms).then(() => {
            throw new Error(`not settled within ${ms} ms`);
        }),
    ]) as Promise<T>;
}

suite('Nexie: opening and closing', () => {
    test('close() during open() cancels it, and a new open() works', async () => {
        const db = friendsDb();
        const first = settled(db.open());
        db.close();
        const second = settled(db.open());

        assert.equal(await first, 'DatabaseClosedError');
        assert.equal(await second, 'opened');
        assert.isTrue(db.isOpen());
        await db.friends.add({ name: 'Ann', age: 1 });

        // Hangs if the cancelled attempt left its connection behind.
        db.close();
        await within(Nexie.delete(db.name));
    });

    test('close() during open() leaves the database closed', async () => {
        const db = friendsDb();
        const opening = settled(db.open());
        db.close();
        assert.equal(await opening, 'DatabaseClosedError');
        await tick();
        assert.isFalse(db.isOpen());
        await within(Nexie.delete(db.name));
    });

    test('close() during a dynamic open()', async () => {
        const declared = friendsDb();
        await declared.open();
        declared.close();

        const db = new Nexie(declared.name);
        const opening = settled(db.open());
        db.close();
        assert.equal(await opening, 'DatabaseClosedError');
        await within(Nexie.delete(db.name));
    });

    test('a query waiting for a cancelled open rejects', async () => {
        const db = friendsDb();
        const query = settled(db.friends.count());
        db.close();
        assert.equal(await within(query), 'DatabaseClosedError');
        await dispose(db);
    });

    test('a forced close reopens on the next query', async () => {
        const db = friendsDb();
        await db.friends.add({ name: 'Ann', age: 1 });
        // What a browser does when, say, the user clears site data.
        const connection = db.idbdb!;
        connection.close();
        connection.onclose!(new Event('close'));

        assert.isFalse(db.isOpen());
        assert.equal(await within(db.friends.count()), 1);
        await dispose(db);
    });

    test('an older declared version keeps the newer database intact', async () => {
        const newer = new Nexie(freshName());
        newer.version(3).stores({ friends: '++id', extra: 'id' });
        await newer.open();
        newer.close();

        const older = new Nexie(newer.name);
        older.version(1).stores({ friends: '++id' });
        await older.open();
        assert.equal(older.verno, 3);
        assert.include([...older.idbdb!.objectStoreNames], 'extra');
        await dispose(older);
    });
});

suite('Nexie: populate and upgrades', () => {
    test('an async populate subscriber that throws fails the open', async () => {
        const db = friendsDb();
        db.on('populate', async () => {
            await db.table('friends').add({ name: 'Ann', age: 1 });
            throw new Error('no');
        });
        assert.equal(await settled(db.open()), 'Error');
        assert.isFalse(await Nexie.exists(db.name));
    });

    test('a failed upgrade leaves the declared schema usable', async () => {
        const old = new Nexie(freshName());
        old.version(1).stores({ people: 'id' });
        await old.open();
        old.close();

        let fail = true;
        const db = new Nexie(old.name);
        db.version(1).stores({ people: 'id' });
        db.version(2).stores({ people: null, persons: 'id' }).upgrade(async (trans) => {
            await trans.table('people').count();
            if (fail) throw new Error('no');
        });
        assert.equal(await settled(db.open()), 'Error');
        assert.deepEqual(db.tables.map((table) => table.name), ['persons']);

        fail = false;
        assert.equal(await settled(db.open()), 'opened');
        assert.deepEqual([...db.idbdb!.objectStoreNames], ['persons']);
        await dispose(db);
    });
});

suite('Nexie: transactions', () => {
    // Dexie creates the table when it opens the database.
    test('a query on a table that is not on disk rejects', async () => {
        const name = freshName('gone');
        const newer = new Nexie(name);
        newer.version(2).stores({ people: 'id' });
        await newer.open();
        newer.close();
        const older = new Nexie(name);
        older.version(1).stores({ people: 'id', gone: 'id' });
        await older.open();
        // It used to throw here, before there was a promise to catch.
        const query = older.table('gone').count();
        assert.equal(await settled(query), 'NotFoundError');
        await dispose(older);
    });

    const foreign: Record<string, () => Promise<unknown>> = {
        'a timer': () => tick(),
        'a timer of 0 ms': () => tick(0),
        'a chain of native promises': async () => {
            for (let i = 0; i < 50; i++) await Promise.resolve();
        },
    };
    for (const [title, wait] of Object.entries(foreign)) {
        test(`a foreign await after a write is a ForeignAwaitError: ${title}`, async () => {
            const db = friendsDb();
            await db.open();
            const result = await settled(
                db.transaction('rw', db.friends, async () => {
                    await db.friends.add({ name: 'Ann', age: 1 });
                    await wait();
                    await db.friends.count();
                }),
            );
            assert.equal(result, 'ForeignAwaitError');
            await dispose(db);
        });
    }

    // Too short to end the transaction, but the scope is lost all the same.
    for (const [title, wait] of Object.entries({
        'a resolved promise': () => Promise.resolve(),
        'an async function': async () => {},
    })) {
        test(`a foreign await after a write is a ForeignAwaitError: ${title}`, async () => {
            const db = friendsDb();
            await db.open();
            const result = await settled(
                db.transaction('rw', db.friends, async () => {
                    await db.friends.add({ name: 'Ann', age: 1 });
                    await wait();
                    await db.friends.count();
                }),
            );
            assert.equal(result, 'ForeignAwaitError');
            await dispose(db);
        });
    }

    test('a write inside a locked operation does not deadlock', async () => {
        const db = friendsDb();
        await db.friends.add({ name: 'Ann', age: 1 });
        await db.friends.add({ name: 'Bob', age: 2 });
        let inner: PromiseLike<unknown> | undefined;
        await within(
            db.transaction('rw', db.friends, () =>
                db.friends.toCollection().modify((friend) => {
                    friend.age++;
                    inner ??= db.friends.where('name').equals('Bob').modify({ email: 'b' });
                }),
            ),
        );
        await inner;
        assert.equal(await db.friends.where('age').above(1).count(), 2);
        await dispose(db);
    });

    test('operations started during a locked one run in order', async () => {
        const db = friendsDb();
        await db.friends.add({ name: 'Ann', age: 1 });
        const seen: number[] = [];
        await db.transaction('rw', db.friends, () => {
            for (let i = 0; i < 5; i++) {
                void db.friends.update(1, { age: 10 + i });
                void db.friends.get(1).then((friend) => seen.push(friend!.age));
            }
        });
        assert.deepEqual(seen, [10, 11, 12, 13, 14]);
        await dispose(db);
    });
});

suite('Nexie: or() with limit() and offset()', () => {
    test('a record both sides match counts once', async () => {
        const db = friendsDb('id, name, age');
        await db.friends.bulkAdd(
            [1, 2, 3, 4].map((id) => ({ id, name: 'x', age: id })),
        );
        const both = () =>
            db.friends.where('id').belowOrEqual(3).or('age').aboveOrEqual(2);
        assert.lengthOf(await both().toArray(), 4);
        assert.lengthOf(await both().limit(3).toArray(), 3);
        assert.lengthOf(await both().offset(3).toArray(), 1);
        await dispose(db);
    });

    test('offsets around a filter each skip once', async () => {
        const db = friendsDb('id, name, age');
        await db.friends.bulkAdd(
            [1, 2, 3, 4, 5, 6].map((id) => ({ id, name: 'x', age: id })),
        );
        const query = db.friends.toCollection().offset(2).and(() => true).offset(2);
        assert.deepEqual(await query.primaryKeys(), [5, 6]);
        assert.deepEqual(await query.primaryKeys(), [5, 6]);
        await dispose(db);
    });

    test('a limit before or() stays with its own side', async () => {
        const db = friendsDb('id, name, age');
        await db.friends.bulkAdd(
            [1, 2, 3, 4].map((id) => ({ id, name: 'x', age: id })),
        );
        const query = db.friends.where('id').above(0).limit(1).or('age').equals(4);
        assert.equal(await query.delete(), 2);
        assert.deepEqual(await db.friends.toCollection().primaryKeys(), [2, 3]);
        await dispose(db);
    });
});

suite('Nexie: liveQuery', () => {
    test('a write that lands during a re-run is not missed', async () => {
        const db = friendsDb('id, name');
        await db.friends.bulkAdd([
            { id: 1, name: 'one', age: 1 },
            { id: 2, name: 'two', age: 2 },
        ]);

        // The first run reads record 1 only; later runs read both, and pause
        // after reading record 2 so that a write can slip in.
        let runs = 0;
        let release = (): void => {};
        const results: string[] = [];
        const subscription = liveQuery(async () => {
            const run = ++runs;
            const first = await db.friends.get(1);
            if (run === 1) return first!.name;
            const second = await db.friends.get(2);
            if (run === 2) await new Promise<void>((resolve) => { release = resolve; });
            return `${first!.name} ${second!.name}`;
        }).subscribe((value) => results.push(value));

        await tick();
        await db.friends.update(1, { name: 'ONE' });
        await tick();
        await db.friends.update(2, { name: 'TWO' });
        release();
        await tick(30);

        subscription.unsubscribe();
        assert.equal(results.at(-1), 'ONE TWO');
        await dispose(db);
    });

    test('an index containing the generated key wakes its queries', async () => {
        const db = friendsDb('++id, [name+id]');
        await db.open();
        const counts: number[] = [];
        const subscription = liveQuery(() =>
            db.friends.where('[name+id]').between(['Ann', 0], ['Ann', 1e9]).count(),
        ).subscribe((value) => counts.push(value));
        await tick();
        await db.friends.add({ name: 'Ann', age: 1 });
        await tick(20);
        await db.friends.bulkPut([{ name: 'Ann', age: 2 }]);
        await tick(20);

        subscription.unsubscribe();
        assert.deepEqual(counts, [0, 1, 2]);
        await dispose(db);
    });
});
