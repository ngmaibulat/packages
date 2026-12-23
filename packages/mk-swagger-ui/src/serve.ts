import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";

import { CliError } from "./errors";

/**
 * Static file server for previewing a generated bundle.
 *
 * The published version ended with `npx serve dist`, which blocked the
 * terminal on every run and needed the network for a package that otherwise
 * needs neither. This is the same preview with no dependency, and it only runs
 * when --serve is passed.
 */

const MIME: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".map": "application/json; charset=utf-8",
};

export interface ServeOptions {
    root: string;
    port?: number;
    host?: string;
}

function listen(server: http.Server, port: number, host: string): Promise<void> {
    return new Promise((resolve, reject) => {
        server.once("error", (err: NodeJS.ErrnoException) => {
            const reason = err.code === "EADDRINUSE" ? "the port is in use" : err.message;
            reject(new CliError(`could not listen on ${host}:${port}: ${reason}`));
        });
        server.listen(port, host, resolve);
    });
}

/** Rejects if `serve` could not listen there, to find out before building. */
export async function checkPort(port: number, host = "127.0.0.1"): Promise<void> {
    const server = http.createServer();
    await listen(server, port, host);
    await new Promise((resolve) => server.close(resolve));
}

/** Resolves once the server is listening. */
export async function serve(options: ServeOptions): Promise<http.Server> {
    const { root, port = 3000, host = "127.0.0.1" } = options;
    const rootDir = path.resolve(root);

    const server = http.createServer((req, res) => {
        respond(rootDir, req, res).catch((err) => {
            console.error(err);
            res.destroy();
        });
    });

    await listen(server, port, host);

    console.log(`Serving ${rootDir} on http://${host}:${port}`);
    console.log("Press Ctrl+C to stop");

    return server;
}

async function respond(
    rootDir: string,
    req: http.IncomingMessage,
    res: http.ServerResponse
): Promise<void> {
    let requested: string;

    try {
        // Not `new URL()`, which rejects `//`: only the path matters here.
        requested = decodeURIComponent((req.url ?? "/").split(/[?#]/, 1)[0]);
    } catch {
        res.writeHead(400, { "content-type": "text/plain" }).end("Bad Request");
        return;
    }

    const target = path.join(
        rootDir,
        requested.endsWith("/") ? `${requested}index.html` : requested
    );

    // path.join collapses `..`, so this catches any attempt to escape the
    // served directory before the read happens.
    if (target !== rootDir && !target.startsWith(rootDir + path.sep)) {
        res.writeHead(403).end("Forbidden");
        return;
    }

    try {
        const body = await fs.readFile(target);
        const type = MIME[path.extname(target)] ?? "application/octet-stream";

        res.writeHead(200, {
            "content-type": type,
            "content-length": body.byteLength,
        }).end(body);
    } catch {
        res.writeHead(404, { "content-type": "text/plain" }).end("Not Found");
    }
}
