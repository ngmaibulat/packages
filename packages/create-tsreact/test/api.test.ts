import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";

import { baseUrl, commonPrefix, pathOf } from "@/bruno/emit.js";
import { readBaseUrl } from "@/bruno/emitConfig.js";
import { parseBru } from "@/bruno/parse.js";
import type { ApiSpec, Endpoint } from "@/bruno/spec.js";
import { scope } from "@/cli.js";
import type { Opts } from "@/cli.js";
import genDbSchema from "@/genDbSchema.js";
import genSwTs from "@/genSwTs.js";

const root = path.resolve(import.meta.dirname, "..");

//the real command, run from its sources
function cli(cwd: string, args: string[], env: Record<string, string> = {}) {
    return new Promise<{ code: number | null; output: string }>((resolve) => {
        const child = spawn(
            process.execPath,
            [
                "--import",
                path.join(root, "test/register.ts"),
                path.join(root, "src/index.ts"),
                ...args,
            ],
            { cwd, env: { ...process.env, NO_COLOR: "1", npm_config_user_agent: "pnpm/11", ...env } },
        );
        let output = "";
        child.stdout.on("data", (chunk) => (output += chunk));
        child.stderr.on("data", (chunk) => (output += chunk));
        child.on("close", (code) => resolve({ code, output }));
    });
}

describe("commonPrefix", () => {
    const cases: [string, string[], string][] = [
        ["whole segments", ["http://x/v1/users", "http://x/v1/userGroups"], "http://x/v1"],
        ["never a placeholder", ["http://x/users/:id/a", "http://x/users/:id/b"], "http://x/users"],
        ["leaves the last segment", ["http://x/v1/users"], "http://x/v1"],
        ["the origin at least", ["http://x/a", "http://x/b"], "http://x"],
        ["two hosts share nothing", ["http://x/a", "http://y/a"], ""],
        ["ports are part of the host", ["http://x:1/a", "http://x:12/a"], ""],
        ["nothing", [], ""],
    ];

    for (const [name, urls, expected] of cases) {
        it(name, () => assert.equal(commonPrefix(urls), expected));
    }

    it("base and path always add up to the url", () => {
        for (const [, urls] of cases) {
            const endpoints = urls.map((url, i) => ({ name: `e${i}`, url }) as Endpoint);
            const spec = { endpoints, vars: {} } as ApiSpec;
            for (const e of endpoints) {
                assert.equal(baseUrl(spec) + pathOf(spec, e), e.url);
            }
        }
    });

    it("an endpoint at the base itself", () => {
        const e = { name: "root", url: "http://x" } as Endpoint;
        const spec = { endpoints: [e], vars: {} } as unknown as ApiSpec;
        assert.equal(baseUrl(spec) + pathOf(spec, e), "http://x");
    });
});

describe("readBaseUrl", () => {
    const config = (value: string) =>
        `export type ApiConfig = {\n    baseUrl: string;\n};\nexport const config: ApiConfig = {\n    //baseUrl: 'http://old',\n    baseUrl: ${value},\n};`;

    it("reads a plain string and nothing else", () => {
        assert.equal(readBaseUrl(config("'http://x/v1'")), "http://x/v1");
        assert.equal(readBaseUrl(config('"http://x"')), "http://x");
        assert.equal(readBaseUrl(config("''")), "");
        assert.equal(readBaseUrl(config("process.env.API_URL ?? ''")), undefined);
        assert.equal(readBaseUrl(config("`${host}/v1`")), undefined);
    });
});

describe("parseBru", () => {
    it("takes docs as prose", () => {
        const blocks = parseBru(
            'docs {\n  A 5" screen, and a lone { too.\n}\n\nget {\n  url: http://x/a\n}\n',
            "a.bru",
        );
        assert.match(blocks.get("docs")!.content, /5" screen/);
        assert.match(blocks.get("get")!.content, /http:\/\/x\/a/);
    });

    it("recovers from an unpaired quote in a script", () => {
        const blocks = parseBru(
            "script:pre-request {\n  // 5\" screen\n}\n\nget {\n  url: http://x/a\n}\n",
            "a.bru",
        );
        assert.ok(blocks.has("get"));
    });
});

describe("templates", () => {
    it("the timestamp default is an expression", () => {
        assert.match(genDbSchema(), /\.default\(sql`\(CURRENT_TIMESTAMP\)`\)/);
    });

    it("the service worker caches good responses, per build", () => {
        const sw = genSwTs();
        assert.match(sw, /if \(res\.ok\) \{[^}]*cache\.put/s);
        assert.match(sw, /"shell-" \+ BUILD_ID/);
        //or a new worker fills its cache with the previous build
        assert.match(sw, /new Request\(url, \{ cache: "reload" \}\)/);
        assert.match(sw, /fetch\(req, \{ cache: "no-cache" \}\)/);
    });

    it("the package scope is a valid npm name", () => {
        assert.equal(scope({ name: "My App's" } as Opts), "@my-app-s");
    });
});

describe("the command", () => {
    let tmp = "";
    let collection = "";
    let server: http.Server;
    let host = "";
    const seen: { method: string; url: string; auth?: string }[] = [];

    const write = (rel: string, body: string) => {
        const file = path.join(collection, rel);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, body);
    };
    const request = (name: string, url: string, extra = "", method = "get", auth = "") =>
        write(
            `${name}.bru`,
            `meta {\n  name: ${name}\n}\n\n${method} {\n  url: ${url}\n${auth ? `  auth: ${auth}\n` : ""}}\n\n${extra}`,
        );
    const read = (app: string, rel: string) => fs.readFileSync(path.join(tmp, app, rel), "utf8");

    before(async () => {
        server = http.createServer((req, res) => {
            seen.push({ method: req.method!, url: req.url!, auth: req.headers.authorization });
            res.setHeader("content-type", "application/json");
            res.end('{"id":1}');
        });
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    after(() => server.close());

    beforeEach(() => {
        tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tsreact-test-"));
        collection = path.join(tmp, "collection");
        seen.length = 0;
        write("bruno.json", '{ "name": "fixture" }');
        write("environments/local.bru", `vars {\n  base: ${host}\n}\n`);
        write("environments/prod.bru", "vars {\n  base: https://api.example.com\n}\n");
    });
    const cleanup: string[] = [];
    beforeEach(() => void cleanup.push(tmp));
    after(() => cleanup.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

    //every url the generated client would call
    const urls = (app: string) => {
        const base = readBaseUrl(read(app, "apps/web/src/api/config.ts"))!;
        const queries = read(app, "apps/web/src/api/queries.ts");
        return [...queries.matchAll(/path: ['`](.*)['`],/g)].map((m) => base + m[1]).sort();
    };

    it("regenerating keeps the urls right when an endpoint is added", async () => {
        request("list", "{{base}}/v1/users/list");
        request("top", "{{base}}/v1/users/top");
        assert.equal((await cli(tmp, ["app", "--api", collection, "--api-env", "local"])).code, 0);
        assert.deepEqual(urls("app"), [`${host}/v1/users/list`, `${host}/v1/users/top`]);

        const app = path.join(tmp, "app");
        const add = (name: string, url: string) =>
            fs.writeFileSync(
                path.join(app, `api/${name}.bru`),
                `meta {\n  name: ${name}\n}\nget {\n  url: ${url}\n}\n`,
            );

        //under the base; the environment is remembered
        add("one", "{{base}}/v1/users/one");
        const inside = await cli(app, ["api"]);
        assert.equal(inside.code, 0, inside.output);
        assert.ok(urls("app").includes(`${host}/v1/users/one`));

        //outside it: nothing is written, and the message says what to do
        add("groups", "{{base}}/v1/groups");
        const queries = read("app", "apps/web/src/api/queries.ts");
        const outside = await cli(app, ["api"]);
        assert.equal(outside.code, 1);
        assert.match(outside.output, /Nothing was written/);
        assert.equal(read("app", "apps/web/src/api/queries.ts"), queries);

        //following the message works
        for (const [file, from, to] of [
            ["apps/web/src/api/config.ts", `'${host}/v1/users'`, `'${host}/v1'`],
            ["package.json", `"base": "${host}/v1/users"`, `"base": "${host}/v1"`],
        ]) {
            const text = read("app", file);
            assert.ok(text.includes(from), `${file} has ${from}`);
            fs.writeFileSync(path.join(app, file), text.replace(from, to));
        }
        const fixed = await cli(app, ["api"]);
        assert.equal(fixed.code, 0, fixed.output);
        assert.deepEqual(
            urls("app"),
            ["groups", "users/list", "users/one", "users/top"].map((p) => `${host}/v1/${p}`),
        );
    });

    it("a config.ts pointing at another server is kept, and the paths still fit", async () => {
        request("list", "{{base}}/v1/list");
        await cli(tmp, ["app", "--api", collection, "--api-env", "local"]);
        const config = path.join(tmp, "app/apps/web/src/api/config.ts");
        fs.writeFileSync(
            config,
            fs.readFileSync(config, "utf8").replace(`'${host}/v1'`, "'https://live.example.com/v1'"),
        );

        const got = await cli(path.join(tmp, "app"), ["api"]);
        assert.equal(got.code, 0, got.output);
        assert.deepEqual(urls("app"), ["https://live.example.com/v1/list"]);
    });

    it("sends bearer tokens and query variables, and writes neither into the client", async () => {
        request(
            "own",
            "{{base}}/own?key={{apiKey}}",
            "auth:bearer {\n  token: {{apiToken}}\n}\n",
            "get",
            "bearer",
        );
        write(
            "environments/local.bru",
            `vars {\n  base: ${host}\n  plain: p-secret\n}\n`,
        );
        write("collection.bru", "auth {\n  mode: bearer\n}\n\nauth:bearer {\n  token: {{apiToken}}\n}\n");
        request("inherited", "{{base}}/inherited", "", "get", "inherit");
        request(
            "open",
            "{{base}}/open",
            "headers {\n  Accept: text/x\n  X-Acme: {{plain}}\n  X-API-Key: l-secret\n}\n",
            "get",
            "none",
        );

        const got = await cli(tmp, ["app", "--api", collection, "--api-env", "local"], {
            apiKey: "k-secret",
            apiToken: "t-secret",
        });
        assert.equal(got.code, 0, got.output);

        const by = (name: string) => seen.find((r) => r.url.startsWith(`/${name}`));
        assert.equal(by("own")?.url, "/own?key=k-secret");
        assert.equal(by("own")?.auth, "Bearer t-secret");
        assert.equal(by("inherited")?.auth, "Bearer t-secret");
        assert.equal(by("open")?.auth, undefined);

        const queries = read("app", "apps/web/src/api/queries.ts");
        assert.match(queries, /Accept: 'text\/x'/);
        assert.match(queries, /set in config\.ts if needed: X-Acme, X-API-Key/);
        assert.doesNotMatch(queries, /[pl]-secret/);

        for (const file of fs.readdirSync(path.join(tmp, "app"), { recursive: true })) {
            const full = path.join(tmp, "app", String(file));
            if (fs.statSync(full).isFile()) {
                assert.doesNotMatch(fs.readFileSync(full, "utf8"), /[kt]-secret/, String(file));
            }
        }
    });

    it("sends a query that is already encoded as it is", async () => {
        request("find", "{{base}}/find?q=a%20b&f%5Bx%5D=1&p=100%");
        request(
            "block",
            "{{base}}/block?q=a%20b",
            "params:query {\n  q: a%20b\n}\n",
        );
        await cli(tmp, ["app", "--api", collection, "--api-env", "local"]);
        assert.deepEqual(seen.map((r) => r.url).sort(), [
            "/block?q=a%20b",
            "/find?q=a%20b&f%5Bx%5D=1&p=100%25",
        ]);
        assert.match(read("app", "apps/web/src/api/queries.ts"), /'f\[x\]'/);
    });

    it("remembers the environment for an app that had none recorded", async () => {
        request("list", "{{base}}/v1/list");
        await cli(tmp, ["app", "--api", collection, "--api-env", "local"]);
        const app = path.join(tmp, "app");
        const file = path.join(app, "package.json");
        const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
        delete pkg.tsreact.env;
        fs.writeFileSync(file, JSON.stringify(pkg, null, 4) + "\n");

        assert.equal((await cli(app, ["api"])).code, 1);
        assert.equal((await cli(app, ["api", "--api-env", "local"])).code, 0);
        assert.equal((await cli(app, ["api"])).code, 0);
        assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).tsreact.env, "local");
    });

    it("--api-sample=all tries what was skipped before, and only that", async () => {
        request("list", "{{base}}/list");
        request("create", "{{base}}/create", "", "post");
        await cli(tmp, ["app", "--api", collection, "--api-env", "local"]);
        assert.deepEqual(seen.map((r) => r.method), ["GET"]);

        const got = await cli(path.join(tmp, "app"), ["api", "--api-sample=all"]);
        assert.equal(got.code, 0, got.output);
        assert.deepEqual(seen.map((r) => r.method), ["GET", "POST"]);
        assert.equal(JSON.parse(read("app", "api/samples.json")).endpoints.create.status, 200);
    });

    it("prints pnpm commands, a note for npm users, and a quoted cd", async () => {
        const npm = await cli(tmp, ["my app"], { npm_config_user_agent: "npm/11.0.0 node/v26" });
        assert.equal(npm.code, 0, npm.output);
        assert.match(npm.output, /cd "my app"/);
        assert.match(npm.output, /pnpm install/);
        assert.match(npm.output, /needs pnpm/);

        const pnpm = await cli(tmp, ["plain"]);
        assert.match(pnpm.output, /cd plain/);
        assert.doesNotMatch(pnpm.output, /needs pnpm/);
    });

    it("refuses a name that would generate broken code", async () => {
        const got = await cli(tmp, ["{x}"]);
        assert.equal(got.code, 1);
        assert.ok(!fs.existsSync(path.join(tmp, "{x}")));
    });
});
