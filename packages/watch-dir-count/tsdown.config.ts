import { defineConfig } from "tsdown";

export default defineConfig({
    // index.ts is the `wdc` bin, which watches until it is stopped. Importing the
    // package must not start that, so `main` is lib.ts.
    entry: ["src/index.ts", "src/lib.ts"],
    format: ["esm"],
    outDir: "dist",
    dts: true,

    minify: false,
    platform: "node",
    target: "node22",

    outExtensions: () => ({ js: ".js", dts: ".d.ts" }),

    publint: true,
    attw: { profile: "esm-only" },
});
