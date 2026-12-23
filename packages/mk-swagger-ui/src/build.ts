import fs from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";

import { BUNDLE_NAME, scalarBundle } from "./assets";
import { CliError } from "./errors";
import { indexHtml, scalarInitializer } from "./initializer";

export interface BuildOptions {
    /** Path to the OpenAPI/Swagger YAML (or JSON) document. */
    input: string;
    /** Directory to generate into. Created if missing. */
    outDir: string;
    /** Write into `outDir` even when it already exists. */
    force?: boolean;
    /** Load Scalar's default webfonts from fonts.scalar.com. */
    fonts?: boolean;
}

export interface BuildResult {
    outDir: string;
    /** Name of the converted spec inside `outDir`, e.g. `openapi.json`. */
    specFile: string;
    /** Title the page was given. */
    title: string;
    /** Everything written, relative to `outDir`. */
    written: string[];
    /** What the site will show incompletely or differently. */
    warnings: string[];
}

/** The document's own title, falling back to the input filename. */
export function documentTitle(doc: unknown, input: string): string {
    const info = (doc as { info?: { title?: unknown } } | null)?.info;

    if (info && typeof info.title === "string" && info.title.trim()) {
        return info.title.trim();
    }

    return path.parse(input).name;
}

async function isFile(target: string): Promise<boolean> {
    try {
        return (await fs.stat(target)).isFile();
    } catch {
        return false;
    }
}

async function exists(target: string): Promise<boolean> {
    try {
        await fs.stat(target);
        return true;
    } catch {
        return false;
    }
}

/** Read a YAML document and return it as a plain object. */
export async function readDocument(input: string): Promise<unknown> {
    if (!(await isFile(input))) {
        throw new CliError(`input file ${input} does not exist`);
    }

    let text: string;

    try {
        text = await fs.readFile(input, "utf8");
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new CliError(`could not read ${input}: ${reason}`);
    }

    let doc: unknown;

    try {
        // Merge keys (`<<: *base`) are YAML 1.1, off by default, and common in
        // OpenAPI documents. Integers are read as BigInt so that a large one
        // is not rounded before anybody can notice.
        doc = safeIntegers(YAML.parse(text, { merge: true, intAsBigInt: true }));
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new CliError(`could not parse ${input}: ${reason}`, 2);
    }

    if (doc === null || typeof doc !== "object" || Array.isArray(doc)) {
        throw new CliError(`${input} is not an OpenAPI document`, 2);
    }

    return doc;
}

/** Turn every BigInt that a number can hold back into a number. */
function safeIntegers(value: unknown, seen = new Set<object>()): unknown {
    if (typeof value === "bigint") {
        const number = Number(value);
        return Number.isSafeInteger(number) ? number : value;
    }

    // An alias makes the same object appear twice, or inside itself.
    if (value !== null && typeof value === "object" && !seen.has(value)) {
        seen.add(value);
        const container = value as Record<string, unknown>;

        for (const key of Object.keys(container)) {
            container[key] = safeIntegers(container[key], seen);
        }
    }

    return value;
}

/** JSON with every integer written out in full. */
export function toJson(doc: unknown): string {
    // Node 22 has JSON.rawJSON; TypeScript's lib does not know it yet.
    const { rawJSON } = JSON as unknown as { rawJSON(text: string): unknown };

    return JSON.stringify(
        doc,
        (_key, value) => (typeof value === "bigint" ? rawJSON(String(value)) : value),
        2
    );
}

/** What the generated site will not show the way the document says it. */
export function findProblems(doc: unknown): string[] {
    const refs = new Set<string>();
    const integers = new Set<string>();
    const seen = new Set<object>();

    const visit = (value: unknown, key = "") => {
        if (typeof value === "bigint") {
            integers.add(String(value));
        } else if (typeof value === "string") {
            if (key === "$ref" && !value.startsWith("#")) refs.add(value);
        } else if (value !== null && typeof value === "object" && !seen.has(value)) {
            seen.add(value);
            for (const [name, child] of Object.entries(value)) visit(child, name);
        }
    };

    visit(doc);

    return [
        ...[...refs].map((ref) => `$ref to another file is not included: ${ref}`),
        ...[...integers].map((value) => `browsers will show a rounded value for ${value}`),
    ];
}

/**
 * Generate a self-contained Scalar API reference for `input` into `outDir`.
 *
 * Everything written lands inside `outDir`. The published 1.0.x versions
 * installed npm packages into the caller's working directory and left a
 * package.json behind; nothing outside `outDir` is touched here.
 */
export async function build(options: BuildOptions): Promise<BuildResult> {
    const { input, outDir, force = false, fonts = false } = options;

    const doc = await readDocument(input);

    // The original refused outright when the output directory existed. Keep
    // that as the default and let --force opt in, rather than removing a
    // directory the caller may have put something else in.
    if (!force && (await exists(outDir))) {
        throw new CliError(
            `directory ${outDir} already exists -- remove it or pass --force`
        );
    }

    if ((await exists(outDir)) && !(await fs.stat(outDir)).isDirectory()) {
        throw new CliError(`${outDir} is a file, not a directory`);
    }

    let json: string;

    try {
        json = toJson(doc);
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new CliError(`could not convert ${input} to JSON: ${reason}`, 2);
    }

    const specFile = `${path.parse(input).name}.json`;
    const title = documentTitle(doc, input);
    const written: string[] = [];

    try {
        await fs.mkdir(outDir, { recursive: true });

        await fs.copyFile(scalarBundle(), path.join(outDir, BUNDLE_NAME));
        written.push(BUNDLE_NAME);

        await fs.writeFile(path.join(outDir, "index.html"), indexHtml(title));
        written.push("index.html");

        await fs.writeFile(
            path.join(outDir, "scalar-initializer.js"),
            scalarInitializer({ specFile, fonts })
        );
        written.push("scalar-initializer.js");

        await fs.writeFile(
            path.join(outDir, specFile),
            `${json}\n`
        );
        written.push(specFile);
    } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new CliError(`could not write to ${outDir}: ${reason}`);
    }

    return { outDir, specFile, title, written, warnings: findProblems(doc) };
}
