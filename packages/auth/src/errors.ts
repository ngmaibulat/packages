/** Settings that are missing or unusable. The command cannot run: exit 2. */
export class ConfigError extends Error {}

interface DatabaseError {
    code?: string;
    message?: string;
    sqlMessage?: string;
    errors?: unknown[];
}

/**
 * One line saying what went wrong, safe to print.
 *
 * `sqlMessage` is the server's own text. It comes first because knex can put
 * the whole statement, password hash included, in `message` (db.ts turns that
 * off as well). A refused connection to `localhost` arrives as an
 * AggregateError with an empty message, one inner error per address tried.
 */
export function describeError(err: unknown): string {
    if (typeof err !== "object" || err === null) {
        return String(err);
    }

    const { code, message, sqlMessage, errors } = err as DatabaseError;

    if (sqlMessage) {
        return sqlMessage;
    }
    if (message) {
        return message;
    }
    if (errors?.length) {
        return errors.map(describeError).join("; ");
    }

    return code ?? "unknown error";
}

export function isDuplicate(err: unknown): boolean {
    return (err as DatabaseError | null)?.code === "ER_DUP_ENTRY";
}
