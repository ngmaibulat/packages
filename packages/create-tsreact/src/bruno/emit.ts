import { SAFE, substitute, unresolved } from "./spec.js";
import type { ApiSpec, Endpoint } from "./spec.js";

//Shared helpers for the emit*.ts modules: naming, the split between queries
//and mutations, and working out what belongs in config.baseUrl versus in each
//endpoint's own path.

export function pascal(name: string) {
    return name[0].toUpperCase() + name.slice(1);
}

//GET and HEAD become queries; everything else becomes a mutation hook. Same
//split the sampler uses to decide what is safe to execute.
export function isQuery(e: Endpoint) {
    return SAFE.includes(e.method);
}

export function queries(spec: ApiSpec) {
    return spec.endpoints.filter(isQuery);
}

export function mutations(spec: ApiSpec) {
    return spec.endpoints.filter((e) => !isQuery(e));
}

//Endpoint urls are templates sharing a {{baseUrl}}. Rather than emit that
//variable name into the client, the longest common prefix of the *resolved*
//urls becomes config.baseUrl and each endpoint keeps the remainder. That way
//a collection spanning two hosts still works - the prefix collapses to empty
//and every endpoint carries its full url instead.
//
//Whole segments only, so that /users and /userGroups do not produce a baseUrl
//ending in "/user", and never a placeholder: nothing fills in an :id there.
//Every endpoint keeps at least its last segment.
export function commonPrefix(urls: string[]) {
    const split = urls.map((url) => /^(https?:\/\/[^/]+)(?:\/(.*))?$/.exec(url));
    const origin = split[0]?.[1];

    if (!origin || split.some((m) => m?.[1] !== origin)) {
        return "";
    }

    const paths = split.map((m) => (m?.[2] ?? "").split("/").slice(0, -1));
    let prefix = origin;

    for (const [i, segment] of paths[0].entries()) {
        if (segment.startsWith(":") || paths.some((path) => path[i] !== segment)) {
            break;
        }
        prefix += `/${segment}`;
    }

    return prefix;
}

//resolved url per endpoint, falling back to the raw template when a variable
//could not be resolved - the user then sees the {{var}} in the generated code
//and knows exactly what to fill in
export function resolvedUrls(spec: ApiSpec) {
    const out = new Map<string, string>();

    for (const e of spec.endpoints) {
        out.set(e.name, substitute(e.url, spec.baseVars ?? spec.vars));
    }

    return out;
}

export function baseUrl(spec: ApiSpec) {
    return spec.base ?? commonPrefix(knownUrls(spec));
}

function knownUrls(spec: ApiSpec) {
    return [...resolvedUrls(spec).values()].filter((u) => !unresolved(u).length);
}

//the urls that "base" in front of a path could not produce
export function outside(spec: ApiSpec, base: string) {
    return base ? knownUrls(spec).filter((url) => !isUnder(url, base)) : [];
}

function isUnder(url: string, base: string) {
    return url === base || url.startsWith(base + "/");
}

//what each endpoint contributes after config.baseUrl. Absolute when the
//endpoint does not sit under the common prefix, which is what makes a
//multi-host collection keep working.
export function pathOf(spec: ApiSpec, e: Endpoint) {
    const url = resolvedUrls(spec).get(e.name) as string;
    const base = baseUrl(spec);

    if (base && isUnder(url, base)) {
        return url.slice(base.length);
    }

    return url;
}

//a template literal when the path carries :id placeholders, a plain string
//otherwise. segment() url-encodes, so an id containing a slash cannot escape
//into the path.
export function pathExpression(path: string, params: string[]) {
    if (params.length === 0) {
        return str(path);
    }

    let out = path;
    for (const name of params) {
        out = out.replace(`/:${name}`, "/${segment(params." + name + ")}");
    }

    return "`" + out + "`";
}

//path parameters are required, query parameters are not. Numbers are allowed
//alongside strings because ids are usually numbers and String() is applied
//before anything reaches the url.
export function paramsType(e: Endpoint, indent = "    ") {
    const lines = [
        ...e.path.map((p) => `${indent}${p}: string | number;`),
        ...e.query.map((q) => `${indent}${quoteKey(q)}?: string | number;`),
    ];

    return lines.join("\n");
}

export function hasParams(e: Endpoint) {
    return e.path.length > 0 || e.query.length > 0;
}

export function quoteKey(key: string) {
    return /^[A-Za-z_$][\w$]*$/.test(key) ? key : str(key);
}

//every emitted file uses single quotes, so string literals are built here
//rather than with JSON.stringify - a lone double-quoted path in the middle of
//otherwise single-quoted code reads like someone patched it by hand
export function str(value: string) {
    return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

//params.page where the name allows it, params['odd-name'] where it does not
export function access(key: string) {
    return /^[A-Za-z_$][\w$]*$/.test(key) ? `params.${key}` : `params[${str(key)}]`;
}

//query parameters are forwarded by name; an undefined one is dropped by the
//client rather than sent as the string "undefined"
export function queryObject(e: Endpoint, indent: string) {
    if (e.query.length === 0) {
        return "";
    }

    const pairs = e.query.map((q) => `${indent}    ${quoteKey(q)}: ${access(q)},`).join("\n");

    return `\n${indent}query: {\n${pairs}\n${indent}},`;
}

const SECRET_NAME = /auth|cookie|credential|key|passw|secret|session|signature|token/i;

//Headers worth keeping in the generated client: content negotiation and the
//like. This file is destined for git and for the browser, so a credential must
//not end up in it, and only the user knows which header holds one: "X-Acme: {{acme}}"
//may. So nothing that comes from a variable is written, whatever its name, nor
//anything whose name suggests a secret. config.ts is the place for those.
export function staticHeaders(e: Endpoint) {
    const kept: Record<string, string> = {};
    const left: string[] = [];

    for (const [key, value] of Object.entries(e.headers)) {
        if (SECRET_NAME.test(key) || unresolved(value).length) {
            left.push(key);
        } else {
            kept[key] = value;
        }
    }

    return { kept, left };
}

export function headersObject(e: Endpoint, indent: string) {
    const { kept, left } = staticHeaders(e);
    const names = left.filter((key) => !/^authorization$/i.test(key));

    //a header that silently goes missing is a confusing 401
    const note = names.length
        ? `\n${indent}//not included, set in config.ts if needed: ${names.join(", ").replace(/\s+/g, " ")}`
        : "";
    const pairs = Object.entries(kept).map(([k, v]) => `${indent}    ${quoteKey(k)}: ${str(v)},`);

    if (pairs.length === 0) {
        return note;
    }

    return `${note}\n${indent}headers: {\n${pairs.join("\n")}\n${indent}},`;
}

//the banner every emitted file carries. Nothing in src/api/ except config.ts
//survives a regeneration, so it has to be obvious which file is which.
export function banner(spec: ApiSpec) {
    return `//Generated by create-tsreact from the Bruno collection in ${spec.dir}
//Do not edit: "pnpm api:gen" overwrites this file.
//Response types were inferred from real responses captured in api/samples.json.`;
}
