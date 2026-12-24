import { DBLog } from "@/logging/dblog";

/** Read from the log database, or say why that is not possible and exit with 1. */
export function readLog<T>(logDir: string, read: (db: DBLog) => T): T {
    try {
        return read(new DBLog(logDir, { create: false }));
    } catch (error: any) {
        console.error(`Cannot read the log database: ${error.message}`);
        process.exit(1);
    }
}
