import { describe as suite, it as test } from 'node:test';
import { assert } from 'chai';

import { freshName, Nexie } from './utils.ts';
import { Dexie } from 'dexie';

/**
 * Random query chains, built once and run on both libraries.
 *
 * Seeded, so a failure is reproducible: the message carries the query. What it
 * looks for is the kind of bug the audit found, where each method was right on
 * its own and a combination was not.
 */
type Lib = any;

function random(seed: number): () => number {
    // mulberry32
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

interface Step {
    text: string;
    apply: (query: any) => any;
}

function buildQuery(next: () => number): Step[] {
    const int = (n: number) => Math.floor(next() * n);
    const pick = <T>(items: readonly T[]): T => items[int(items.length)]!;

    const clause = (join: 'where' | 'or'): Step => {
        const index = pick(['id', 'age', 'score']);
        const a = int(8);
        const b = int(8);
        const [low, high] = [Math.min(a, b), Math.max(a, b)];
        const list = Array.from({ length: int(4) }, () => int(8));
        const [text, apply] = pick<[string, (w: any) => any]>([
            [`equals(${a})`, (w) => w.equals(a)],
            [`above(${a})`, (w) => w.above(a)],
            [`belowOrEqual(${a})`, (w) => w.belowOrEqual(a)],
            [`between(${a}, ${b})`, (w) => w.between(a, b)],
            [`between(${a}, ${b}, false, true)`, (w) => w.between(a, b, false, true)],
            [`anyOf(${list})`, (w) => w.anyOf(list)],
            [`noneOf(${list})`, (w) => w.noneOf(list)],
            [`inAnyRange([${low}, ${high}], [${high}, 9])`, (w) => w.inAnyRange([[low, high], [high, 9]])],
        ]);
        return {
            text: `${join}('${index}').${text}`,
            apply: (query) => apply(query[join](index)),
        };
    };

    const steps = [clause('where')];
    for (let i = int(4); i > 0; i--) {
        const n = int(6);
        const kind = int(5);
        if (kind <= 1) steps.push(clause('or'));
        else if (kind === 2) {
            steps.push({
                text: `and(score != ${n})`,
                apply: (query) => query.and((row: any) => row.score !== n),
            });
        } else if (kind === 3) {
            steps.push({ text: `limit(${n})`, apply: (query) => query.limit(n) });
        } else steps.push({ text: `offset(${n})`, apply: (query) => query.offset(n) });
    }
    return steps;
}

const ROWS = Array.from({ length: 8 }, (_, id) => ({
    id,
    age: (id * 3) % 8,
    score: id % 4,
}));

async function open(lib: Lib) {
    const db = new lib(freshName('random'));
    db.version(1).stores({ rows: 'id, age, score' });
    await db.open();
    await db.rows.bulkAdd(ROWS);
    return db;
}

suite('Dexie parity, random queries', () => {
    test('random chains select, count and delete the same rows', async () => {
        const next = random(20261222);
        const nexie = await open(Nexie);
        const dexie = await open(Dexie);

        let compared = 0;
        for (let i = 0; i < 400; i++) {
            const steps = buildQuery(next);
            const text = steps.map((step) => step.text).join('.');
            // After an or(), Dexie counts a record that both sides match twice
            // towards offset() and limit(). Nexie counts it once.
            if (/\.or\(.*\.(limit|offset)\(/.test(text)) continue;
            // And with a filter between two offsets it skips the first one twice.
            if (/\.offset\(.*\.and\(.*\.offset\(/.test(text)) continue;
            compared++;

            const run = async (db: any) => {
                const query = () => steps.reduce((q, step) => step.apply(q), db.rows);
                const sort = (keys: number[]) => keys.sort((a, b) => a - b);
                const selected = sort(await query().primaryKeys());
                const count = await query().count();
                const deleted = await query().delete();
                const left = sort(await db.rows.toCollection().primaryKeys());
                await db.rows.bulkPut(ROWS);
                return { selected, count, deleted, left };
            };
            assert.deepEqual(await run(nexie), await run(dexie), text);
        }

        assert.isAbove(compared, 250);

        await nexie.delete();
        await dexie.delete();
    });
});
