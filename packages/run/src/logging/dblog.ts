import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { LogRecord } from "@/types";

export class DBLog {
    private db;
    private dbpath;

    private sql = `
    CREATE TABLE IF NOT EXISTS runlog (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        dt DATETIME DEFAULT CURRENT_TIMESTAMP,
        cwd varchar,
        cmd varchar,
        args varchar,
        envfile varchar,
        rc int,
        output varchar
    )`;

    private insertSQL =
        "insert into runlog(cwd, cmd, args, envfile, rc, output) values(?, ?, ?, ?, ?, ?)";

    /** Without `create` it is only for reading: nothing is made or changed, and a missing log is empty. */
    constructor(dbdir: string, { create = true } = {}) {
        this.dbpath = `${dbdir}/run.db`;
        this.db = new DatabaseSync(create || existsSync(this.dbpath) ? this.dbpath : ":memory:");

        if (create) {
            this.useWal();
        }

        // Runs finishing together write one after the other instead of failing.
        this.db.exec("PRAGMA busy_timeout = 10000");

        if (create) {
            this.db.exec(this.sql);
        }
    }

    /**
     * Readers then do not wait for a writer, and a write does not wait for a slow
     * disk. A power failure can lose the last rows, but not damage the file.
     */
    private useWal() {
        try {
            this.db.exec("PRAGMA busy_timeout = 1000");
            const row = this.db.prepare("PRAGMA journal_mode = WAL").get();

            // Some network disks cannot do it, and in the old mode this setting is not safe.
            if (row?.journal_mode === "wal") {
                this.db.exec("PRAGMA synchronous = NORMAL");
            }
        } catch {
            // In use by others right now. The old mode works too, and a later run changes it.
        }
    }

    /** False for a moment after another process has made the file. */
    private hasTable(): boolean {
        const query = this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'runlog'");
        return query.get() !== undefined;
    }

    insertLog(
        cwd: string,
        cmd: string,
        args: string[],
        output: string,
        envfile: string,
        rc: number
    ) {
        const argsJson = JSON.stringify(args);
        this.db.prepare(this.insertSQL).run(cwd, cmd, argsJson, envfile, rc, output);
    }

    close() {
        this.db.close();
    }

    getLogs(): LogRecord[] {
        if (!this.hasTable()) {
            return [];
        }

        const query = this.db.prepare("SELECT * FROM runlog ORDER BY id desc");
        const rows = query.all().map((row) => structuredClone(row));
        return rows as LogRecord[];
    }

    getOne(id: number): LogRecord | undefined {
        if (!this.hasTable()) {
            return undefined;
        }

        const query = this.db.prepare("SELECT * FROM runlog where id = ?");
        const row = query.get(id);
        return row as LogRecord | undefined;
    }
}
