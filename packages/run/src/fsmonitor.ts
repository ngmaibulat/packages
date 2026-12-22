import chokidar from "chokidar";
// import fs from "node:fs";
import type { Stats } from "node:fs";

export type FSMonitorEvent = "add" | "change" | "unlink";

export type FSMonitorHandler = (path: string, stats: Stats | undefined) => void;
export type FSMonitorAllHandler = (event: string, path: string, stats: Stats | undefined) => void;
export type FSMonitorErrorHandler = (error: unknown) => void;

export class FSMonitor {
    private readonly path: string;
    private readonly extensions: string[];
    private readonly awaitWriteFinish: boolean;
    private handlers: { [event: string]: FSMonitorHandler } = {};
    private errorHandler: FSMonitorErrorHandler | null = null;
    private allHandler: FSMonitorAllHandler | null = null;

    static events = ["add", "change", "unlink"];

    constructor(path: string, extensions: string[], awaitWriteFinish: boolean) {
        this.path = path;
        this.extensions = extensions;
        this.awaitWriteFinish = awaitWriteFinish;
    }

    setErrorHandler(handler: FSMonitorErrorHandler) {
        this.errorHandler = handler;
    }

    setAllHandler(handler: FSMonitorAllHandler) {
        this.allHandler = handler;
    }

    on(event: FSMonitorEvent, handler: FSMonitorHandler) {
        const validEvent = FSMonitor.events.includes(event);
        if (!validEvent) {
            throw new Error(`Invalid event: ${event}`);
        }

        this.handlers[event] = handler;
    }

    off(event: FSMonitorEvent) {
        delete this.handlers[event];
    }

    /** Start watching. Returns the chokidar watcher so callers can close it. */
    public watch() {
        const watcher = chokidar.watch(this.path, {
            ignoreInitial: true,
            ignored: this.isIgnored.bind(this),
            awaitWriteFinish: this.awaitWriteFinish,
            persistent: true,
            alwaysStat: true,
            depth: 100,
        });

        watcher.on("error", (error) => {
            if (this.errorHandler) {
                this.errorHandler(error);
            }
        });

        watcher.on("all", (event, path, stats) => {
            // Directories have to be watched to see the files in them, but with
            // an extension filter only the files were asked for.
            if (this.extensions.length && event.endsWith("Dir")) {
                return;
            }

            if (this.allHandler) {
                this.allHandler(event, path, stats);
            }
        });

        watcher.on("change", (path, stats) => {
            const event = "change";

            if (this.handlers[event]) {
                this.handlers[event](path, stats);
            }
        });

        watcher.on("add", (path, stats) => {
            const event = "add";

            if (this.handlers[event]) {
                this.handlers[event](path, stats);
            }
        });

        watcher.on("unlink", (path, stats) => {
            const event = "unlink";

            if (this.handlers[event]) {
                this.handlers[event](path, stats);
            }
        });

        return watcher;
    }

    private isIgnored(path: string, stats: Stats | undefined): boolean {
        if (!stats) {
            return false;
        }

        if (stats.isDirectory()) {
            return false;
        }

        if (!stats.isFile()) {
            return true;
        }

        if (this.extensions.length) {
            const monitor = this.extensions.some((ext) => path.endsWith(ext));
            return !monitor;
        }

        return false;
    }
}
