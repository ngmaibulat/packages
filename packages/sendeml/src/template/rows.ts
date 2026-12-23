import fs from "node:fs";

export type Row = Record<string, unknown>;

/** Every problem with a row names it, counted from 1. */
export function rowError(index: number, message: string): Error {
    return new Error(`Row ${index + 1}: ${message}`);
}

/** Where in `value` the first null is, as "a.0.b". */
function findNull(value: unknown, at: string[] = []): string | undefined {
    if (value === null) {
        return at.join(".");
    }
    if (typeof value !== "object") {
        return undefined;
    }

    for (const [name, item] of Object.entries(value)) {
        const found = findNull(item, [...at, name]);
        if (found !== undefined) {
            return found;
        }
    }

    return undefined;
}

/** A JSON array of objects. Throws for anything else. */
export function readJsonRows(file: string): Row[] {
    let data: unknown;

    try {
        data = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (err: any) {
        throw new Error(`Cannot read the data in ${file}: ${err.message}`);
    }

    if (!Array.isArray(data)) {
        throw new Error(`The data must be a JSON array of objects: ${file}`);
    }

    for (const [index, row] of data.entries()) {
        if (typeof row !== "object" || row === null || Array.isArray(row)) {
            throw rowError(index, "not an object");
        }

        // Handlebars would show it as a blank.
        const empty = findNull(row);

        if (empty !== undefined) {
            throw rowError(index, `${empty} is null`);
        }
    }

    return data;
}

const LITERAL_OR_COMMENT =
    /'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g;

/**
 * Throws unless `sql` is a single SELECT, or WITH ... SELECT.
 *
 * SQLite prepares the first statement and silently ignores the rest. The
 * database is opened read-only, which is what stops a WITH ... DELETE.
 */
export function checkQuery(sql: string) {
    const code = sql
        .replace(LITERAL_OR_COMMENT, (text) => (/^(--|\/\*)/.test(text) ? " " : "x"))
        .trim()
        .replace(/[;\s]+$/, "");

    if (!/^(select|with)\b/i.test(code) || code.includes(";")) {
        throw new Error("The query must be a single SELECT");
    }
}

/** The result of one query, without changing the database. */
export async function readSqliteRows(file: string, sql: string): Promise<Row[]> {
    checkQuery(sql);

    // Loaded here because Node prints a warning for it.
    const { DatabaseSync } = await import("node:sqlite");
    let rows: Row[];

    try {
        const db = new DatabaseSync(file, { readOnly: true });

        try {
            const statement = db.prepare(sql);
            // Otherwise a number that JavaScript cannot hold is an error.
            statement.setReadBigInts(true);
            rows = statement.all() as Row[];
        } finally {
            db.close();
        }
    } catch (err: any) {
        throw new Error(`Cannot read the data in ${file}: ${err.message}`);
    }

    return rows.map((row, index) => {
        const result: Row = {};

        for (const [name, value] of Object.entries(row)) {
            if (typeof value === "bigint") {
                result[name] = Number.isSafeInteger(Number(value)) ? Number(value) : value.toString();
            } else if (typeof value === "string" || typeof value === "number") {
                result[name] = value;
            } else {
                throw rowError(index, `${name} is ${value === null ? "NULL" : "binary data"}, not text or a number`);
            }
        }

        return result;
    });
}
