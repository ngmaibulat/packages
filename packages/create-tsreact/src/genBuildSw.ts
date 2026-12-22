//Runs last in the pwa's "build". The browser installs a new service worker only
//when sw.js itself changed, so the hash of everything it caches goes into it.
//A script rather than an esbuild flag, because there is no portable way to
//compute a hash in an npm script.
export default function genBuildSw() {
    const tpl = `
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { build } from "esbuild";

//what the worker caches - keep in step with ASSETS in src/sw.ts
const files = [
    "index.html",
    "app.js",
    "app.css",
    "icon.svg",
    "icon-192.png",
    "manifest.webmanifest",
];

const hash = createHash("sha256");
for (const file of files) {
    hash.update(readFileSync("public/" + file));
}

//a classic script rather than an esm one: a module worker has to be registered
//with {type: "module"}, which is not supported everywhere
await build({
    entryPoints: ["src/sw.ts"],
    outfile: "public/sw.js",
    bundle: true,
    minify: true,
    format: "iife",
    platform: "browser",
    target: "es2022",
    define: { BUILD_ID: JSON.stringify(hash.digest("hex").slice(0, 12)) },
});
`;

    return tpl;
}
