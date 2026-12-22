import type { Knex } from "knex";

import type { User } from "./types.js";

/** Everything the commands need from the database. Only this file queries it. */
export interface UserStore {
    ping(): Promise<void>;
    hasSchema(): Promise<boolean>;
    createSchema(): Promise<void>;
    list(): Promise<Pick<User, "email" | "created_at">[]>;
    find(email: string): Promise<User | undefined>;
    /** Rejects with code ER_DUP_ENTRY if the user exists. */
    create(email: string, hash: string): Promise<void>;
    /** False if there is no such user. */
    setHash(email: string, hash: string): Promise<boolean>;
    /** False if there was no such user. */
    remove(email: string): Promise<boolean>;
    close(): Promise<void>;
}

export function knexStore(db: Knex): UserStore {
    const users = () => db<User>("users");

    return {
        async ping() {
            await db.raw("SELECT 1");
        },

        hasSchema() {
            return db.schema.hasTable("users");
        },

        async createSchema() {
            await db.schema.createTable("users", (table) => {
                table.increments();
                table.string("email").unique();
                table.string("hash");
                table.timestamps(true, true);
            });
        },

        async list() {
            return users().select("email", "created_at");
        },

        async find(email) {
            return users().where({ email }).first();
        },

        async create(email, hash) {
            await users().insert({ email, hash });
        },

        async setHash(email, hash) {
            // The column has no ON UPDATE clause, so set updated_at here.
            const count = await users().where({ email }).update({ hash, updated_at: db.fn.now() });
            return count > 0;
        },

        async remove(email) {
            return (await users().where({ email }).del()) > 0;
        },

        close() {
            return db.destroy();
        },
    };
}
