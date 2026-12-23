#!/usr/bin/env node

import fs from "fs";
import path from "path";

import { collectionFiles, readCollection } from "@/bruno/collection.js";
import { outside, commonPrefix, resolvedUrls } from "@/bruno/emit.js";
import { readBaseUrl } from "@/bruno/emitConfig.js";
import { collect, deserialise } from "@/bruno/sample.js";
import { unresolved } from "@/bruno/spec.js";
import type { ApiSpec, Samples } from "@/bruno/spec.js";
import chalk from "chalk";

import apiFiles, { LEGACY_API_ROOT, apiRoot, preserved } from "./apiFiles.js";
import {
    CliError,
    VERSION,
    parseArgs,
    recordedBase,
    recordedCollection,
    recordedEnv,
    recordedTemplate,
} from "./cli.js";
import type { ApiArgs, Files, Opts, Template } from "./cli.js";
import { help, steps, templateList, templatesJson, usage } from "./help.js";
import expo from "./presets/expo.js";
import extension from "./presets/extension.js";
import fastifyReact from "./presets/fastifyReact.js";
import nextDrizzle from "./presets/nextDrizzle.js";
import pwa from "./presets/pwa.js";
import react from "./presets/react.js";
import rsbuildSpa from "./presets/rsbuildSpa.js";
import viteSpa from "./presets/viteSpa.js";

const PRESETS: Record<Template, (o: Opts) => Files> = {
    react,
    extension,
    pwa,
    expo,
    "vite-spa": viteSpa,
    "rsbuild-spa": rsbuildSpa,
    "next-drizzle": nextDrizzle,
    "fastify-react": fastifyReact,
};

//where the collection is copied to inside the scaffolded app, and where the
//captured responses go. Fixed rather than derived from --api so that
//"pnpm api:gen" has one place to look no matter where the collection came
//from originally.
const API_DIR = "api";
const SAMPLES = "api/samples.json";

//every generator's template literal opens on the line before its content, so
//trim the ends here and give each file exactly one trailing newline.
//Buffers (the pwa's png icons) are written through byte for byte instead.
function writeTree(dir: string, files: Files) {
    for (const [rel, contents] of Object.entries(files)) {
        const target = path.join(dir, rel);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, Buffer.isBuffer(contents) ? contents : contents.trim() + "\n");
    }
}

//absent on a fresh scaffold, which is exactly the case that has to hit the
//network - there is nothing to replay yet
function readSamples(file: string | undefined): Samples {
    if (!file || !fs.existsSync(file)) {
        return {};
    }

    return deserialise(fs.readFileSync(file, "utf8"), file);
}

//Parse the collection, replay or capture its responses, and hand back a spec
//the emitters can use. Separated from both callers because scaffolding and
//regenerating differ only in where the collection and the samples are read
//from.
async function loadSpec(
    collectionDir: string,
    samplesFile: string | undefined,
    args: Pick<ApiArgs, "env" | "mode" | "refresh">,
    recordedAs: string,
): Promise<ApiSpec> {
    const base = readCollection(collectionDir, args.env);

    const samples = await collect(base, {
        mode: args.mode,
        previous: readSamples(samplesFile),
        refresh: args.refresh,
    });

    return { ...base, dir: recordedAs, samples };
}

async function create(dir: string, opts: Opts, args: ApiArgs | undefined) {
    const extra: Files = {};

    if (args) {
        //sampling happens before the directory is created, so a collection
        //that cannot be reached leaves nothing behind to clean up
        opts.api = await loadSpec(args.dir, undefined, args, API_DIR);

        //the app gets its own copy of the collection, so api:gen keeps
        //working even if the directory --api pointed at moves away
        for (const [rel, contents] of Object.entries(collectionFiles(args.dir))) {
            extra[`${API_DIR}/${rel}`] = contents;
        }
    }

    fs.mkdirSync(dir, { recursive: true });
    writeTree(dir, { ...PRESETS[opts.template](opts), ...extra });

    steps(path.relative(process.cwd(), dir) || ".", opts);
}

//What the paths of an existing client are relative to. config.ts says so, unless
//the user has pointed it at another server or made it an expression; then the
//base recorded at generation time does. If neither fits every endpoint there is
//no way to know what the user's baseUrl stands for, and guessing would produce
//urls like /v1/users/users/list.
function existingBase(dir: string, spec: ApiSpec, configFile: string) {
    const candidates = [readBaseUrl(fs.readFileSync(configFile, "utf8")), recordedBase(dir)].filter(
        (base) => base !== undefined,
    );
    const base = candidates.find((candidate) => outside(spec, candidate).length === 0);

    if (base !== undefined) {
        return base;
    }

    const current = candidates[candidates.length - 1] ?? "";
    const wanted = commonPrefix(
        [...resolvedUrls(spec).values()].filter((url) => !unresolved(url).length),
    );
    const list = outside(spec, current)
        .map((url) => `    ${url}`)
        .join("\n");

    throw new CliError(
        `The client's base url does not fit every endpoint. Outside ${current || "it"}:\n${list}\n\n` +
            `Nothing was written. To go on:\n` +
            `    1. change baseUrl in ${path.relative(dir, configFile)} to ` +
            `${wanted ? `the equivalent of ${wanted}` : `''`}\n` +
            `    2. set "base": "${wanted}" under "tsreact" in package.json\n` +
            `    3. run this again`,
    );
}

//"create-tsreact api": rewrite src/api/ from the collection this app already
//carries. config.ts is left alone - it holds the base url and credentials the
//user edited by hand, and clobbering those is the one thing regeneration must
//never do.
async function regenerate(parsed: {
    dir: string;
    env?: string;
    mode: ApiArgs["mode"];
    refresh: boolean;
}) {
    const recorded = recordedCollection(parsed.dir);

    if (!recorded) {
        throw new CliError(
            'No "tsreact" entry in package.json - this is not an app scaffolded with --api',
        );
    }

    const pkg = JSON.parse(fs.readFileSync(path.join(parsed.dir, "package.json"), "utf8"));

    const collectionDir = path.join(parsed.dir, recorded);
    const usualEnv = recordedEnv(parsed.dir);
    const env = parsed.env ?? usualEnv;
    const template = recordedTemplate(parsed.dir);
    const root = template ? apiRoot({ template }) : LEGACY_API_ROOT;
    const config = preserved(root);
    const hasConfig = fs.existsSync(path.join(parsed.dir, config));

    //config.ts stays as it is, so the paths have to keep fitting it: they are
    //worked out with the environment it was generated from, whichever one the
    //requests are run against. Before sampling, which may take a while.
    const existing: Partial<ApiSpec> = {};

    if (hasConfig) {
        const usual = readCollection(collectionDir, usualEnv ?? env);
        existing.baseVars = usual.vars;
        existing.base = existingBase(
            parsed.dir,
            { ...usual, dir: recorded, samples: {} },
            path.join(parsed.dir, config),
        );
    }

    const spec: ApiSpec = {
        ...(await loadSpec(
            collectionDir,
            path.join(parsed.dir, SAMPLES),
            { ...parsed, env },
            recorded,
        )),
        ...existing,
    };

    //the flags do not change what the emitters produce, but the template does
    //decide where it lands - see apiRoot in apiFiles.ts - so that one is read
    //back off the manifest rather than assumed.
    //
    //An absent template key means the app was scaffolded before generated
    //apps were workspaces, so its client is at the flat src/api/. Falling back
    //to "react" here would regenerate into apps/web/src/api instead and leave
    //the real client untouched and stale.
    //
    //husky and the styling flags are false rather than read back off the
    //manifest because regeneration only ever calls apiFiles, which touches
    //neither: the hook and the stylesheet are scaffold-time decisions.
    const opts: Opts = {
        name: pkg.name ?? "app",
        template: template ?? "react",
        tailwind: false,
        daisyui: false,
        husky: false,
        api: spec,
    };

    const files = apiFiles(opts, root);

    if (hasConfig) {
        delete files[config];
    }

    writeTree(parsed.dir, files);

    //an app from before environments were remembered
    if (!usualEnv && spec.env) {
        const file = path.join(parsed.dir, "package.json");
        const source = fs.readFileSync(file, "utf8");
        const indent = /^[ \t]+(?=")/m.exec(source)?.[0] ?? "    ";
        pkg.tsreact.env = spec.env;
        fs.writeFileSync(file, JSON.stringify(pkg, null, indent) + "\n");
    }

    console.log(
        chalk.greenBright(`\nRegenerated ${Object.keys(files).length} file(s) from ${recorded}/\n`),
    );
}

async function main() {
    const parsed = parseArgs(process.argv.slice(2));

    if (parsed.kind === "usage") {
        usage();
        process.exit(1);
    }

    if (parsed.kind === "help") {
        help(VERSION);
        return;
    }

    if (parsed.kind === "version") {
        console.log(VERSION);
        return;
    }

    //plain text on stdout in both modes, so either form can be piped. No
    //chalk here: the table is the output rather than a decoration around it,
    //and colour codes would have to be stripped by whatever reads it.
    if (parsed.kind === "templates") {
        console.log(parsed.json ? templatesJson() : templateList(""));
        return;
    }

    if (parsed.kind === "api") {
        await regenerate(parsed);
        return;
    }

    await create(parsed.dir, parsed.opts, parsed.api);
}

main().catch((err) => {
    if (err instanceof CliError) {
        console.log(chalk.red(err.message));
        process.exit(1);
    }
    throw err;
});
