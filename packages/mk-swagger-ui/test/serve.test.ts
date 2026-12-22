import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

import { serve } from "@/serve";

/** `fetch` would tidy these paths up before sending them. */
function get(port: number, target: string) {
    return new Promise<{ status?: number; body: string }>((resolve, reject) => {
        http.get({ host: "127.0.0.1", port, path: target }, (res) => {
            let body = "";
            res.on("data", (chunk) => (body += chunk));
            res.on("end", () => resolve({ status: res.statusCode, body }));
        }).on("error", reject);
    });
}

test("the preview survives malformed requests", async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "mk-swagger-ui-"));
    await fs.writeFile(path.join(root, "index.html"), "page");
    t.mock.method(console, "log", () => {});
    const server = await serve({ root, port: 0 });
    t.after(() => server.close());
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const { port } = server.address() as AddressInfo;

    assert.equal((await get(port, "/%E0%A4%A")).status, 400);
    assert.equal((await get(port, "//")).status, 200);
    assert.equal((await get(port, "/%00")).status, 404);
    assert.equal((await get(port, "/../../etc/passwd")).status, 403);
    assert.equal((await get(port, "/?x=1")).body, "page");

    await assert.rejects(serve({ root, port }), { name: "CliError", message: /port is in use/ });
});
