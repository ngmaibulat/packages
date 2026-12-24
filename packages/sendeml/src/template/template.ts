import Handlebars from "handlebars";

import { isAddress, parseAddresses, type Address, type Message } from "./compose.js";
import { rowError, type Row } from "./rows.js";

/** The headers a template may have, and what each is called in a message. */
const ADDRESS_HEADERS = { from: "from", to: "to", cc: "cc", "reply-to": "replyTo" } as const;
type AddressHeader = keyof typeof ADDRESS_HEADERS;

const KNOWN = "From, To, Cc, Reply-To, Subject";

type Render = (row: Row, options?: Handlebars.RuntimeOptions) => string;

/** A field given to a helper, and the fields of the `each` and `with` blocks around it. */
type Use = { name: string; blocks: (string | null)[] };

/**
 * Makes `{{log}}` the field of that name. Handlebars would call its helper, which
 * gives a blank, or an error about arguments for `if` and the like.
 */
class FieldsFirst extends Handlebars.Visitor {
    /** Names from `as |name|`, which come before fields. */
    private scopes: string[][] = [];

    /** The fields that the blocks around the current place go through; null for one that is computed. */
    private blocks: Use["blocks"] = [];

    /** Receives the fields given to a helper, as in `{{#if name}}`. */
    private used: Use[];

    constructor(used: Use[]) {
        super();
        this.used = used;
    }

    private addFields({ params, hash }: { params: hbs.AST.Expression[]; hash?: hbs.AST.Hash }) {
        for (const value of [...params, ...(hash?.pairs ?? []).map((pair) => pair.value)]) {
            const { type, data, parts } = value as hbs.AST.PathExpression;

            if (type === "PathExpression" && !data && parts.length > 0 && !this.scopes.flat().includes(parts[0])) {
                this.used.push({ name: parts[0], blocks: [...this.blocks] });
            }
        }
    }

    BlockStatement(block: hbs.AST.BlockStatement) {
        this.addFields(block);

        const { original } = block.path as hbs.AST.PathExpression;

        if (original !== "each" && original !== "with") {
            super.BlockStatement(block);
            return;
        }

        // Not in the types: how Visitor itself goes through a block.
        const visitor = this as any;
        visitor.acceptRequired(block, "path");
        visitor.acceptArray(block.params);
        visitor.acceptKey(block, "hash");
        this.blocks.push(this.blockField(block.params[0]));
        visitor.acceptKey(block, "program");
        this.blocks.pop();
        // {{else}} is for an empty value, so it is not inside.
        visitor.acceptKey(block, "inverse");
    }

    private blockField(value: hbs.AST.Expression | undefined): string | null {
        const { type, data, parts } = (value ?? {}) as hbs.AST.PathExpression;

        if (type !== "PathExpression" || data) {
            return null;
        }

        // `item` from `as |item|` is no field, but `item.list` has one.
        const isScope = parts.length === 1 && this.scopes.flat().includes(parts[0]);
        return isScope ? null : (parts.at(-1) ?? null);
    }

    SubExpression(call: hbs.AST.SubExpression) {
        this.addFields(call);
        super.SubExpression(call);
    }

    Program(program: hbs.AST.Program) {
        this.scopes.push(program.blockParams ?? []);
        super.Program(program);
        this.scopes.pop();
    }

    MustacheStatement(mustache: hbs.AST.MustacheStatement) {
        const path = mustache.path as hbs.AST.PathExpression;
        const isCall = mustache.params.length > 0 || mustache.hash?.pairs.length > 0;

        if (!isCall && Object.hasOwn(Handlebars.helpers, path.original) && !this.scopes.flat().includes(path.original)) {
            path.original = `this.${path.original}`;
        }

        this.addFields(mustache);
        super.MustacheStatement(mustache);
    }
}

/** The names of all fields in `value`, at any depth, and of those that are not empty. */
function addNames(value: unknown, names: Set<string>, filled: Set<string>) {
    if (typeof value === "object" && value !== null) {
        for (const [name, item] of Object.entries(value)) {
            names.add(name);
            if (typeof item === "object" && item !== null ? Object.keys(item).length > 0 : item) {
                filled.add(name);
            }
            addNames(item, names, filled);
        }
    }
}

/**
 * Handlebars takes a missing field in `{{#if}}` or `{{#each}}` for an empty one.
 * That is right for one that only some rows have, but one that no row has is a
 * mistake in the template. Inside a list that is empty in every row nobody can
 * tell, and nothing is written either.
 */
function checkUsed(used: Use[], rows: Row[]) {
    // The length of a list is not among its entries.
    const names = new Set(["length"]);
    const filled = new Set<string>();
    addNames(rows, names, filled);
    const unknown = used.filter(
        ({ name, blocks }) => !names.has(name) && blocks.every((block) => block !== null && filled.has(block))
    );

    if (unknown.length > 0) {
        const list = [...new Set(unknown.map(({ name }) => name))].join(", ");
        throw new Error(`The template uses a field that no row has: ${list}`);
    }
}

/** A missing field is an error, not a blank. Fields given to helpers are added to `used`. */
function compile(source: string, where: string, used: Use[], options: { noEscape?: boolean } = {}): Render {
    let template: hbs.AST.Program;

    try {
        // `compile` alone would not report a mistake before the first row.
        template = Handlebars.parse(source);
    } catch (err: any) {
        throw new Error(`Mistake in the ${where}: ${err.message}`);
    }

    new FieldsFirst(used).accept(template);
    return Handlebars.compile(template, { strict: true, ...options });
}

/** Split before anything is filled in, so that data cannot add a header. */
function splitTemplate(source: string): { headers: Map<string, string>; body: string } {
    // Not /^\r?\n/m: there, ^ also matches between \r and \n.
    const empty = /(?:^|\n)\r?\n/.exec(source);

    if (!empty) {
        throw new Error("The template needs headers, then an empty line, then the text");
    }

    const headers = new Map<string, string>();

    // A line that starts with a space continues the one before it.
    for (const line of source.slice(0, empty.index).replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
        if (!line) {
            continue;
        }

        const at = line.indexOf(":");
        const name = line.slice(0, at).trim().toLowerCase();

        if (at < 0 || !(Object.hasOwn(ADDRESS_HEADERS, name) || name === "subject")) {
            throw new Error(`Not a header a template may have: ${line}. Allowed: ${KNOWN}`);
        }
        if (headers.has(name)) {
            throw new Error(`The template has two headers of this name: ${name}`);
        }

        headers.set(name, line.slice(at + 1).trim());
    }

    if (!headers.has("from")) {
        throw new Error("The template has no From header");
    }

    return { headers, body: source.slice(empty.index + empty[0].length) };
}

/** Prints as harmless text, but still finds what the original finds in `{{lookup}}`. */
class Neutral extends String {
    readonly original: string;

    constructor(original: string) {
        super("x");
        this.original = original;
    }
}

const NEUTRAL_OPTIONS: Handlebars.RuntimeOptions = {
    helpers: {
        lookup: (value: unknown, key: unknown, options: any) =>
            value && options.lookupProperty(value, key instanceof Neutral ? key.original : key),
    },
};

/** The same shape with harmless text, to see how many addresses the template itself has. */
function neutral(value: unknown): unknown {
    if (typeof value === "string") {
        return value && new Neutral(value);
    }
    if (Array.isArray(value)) {
        return value.map(neutral);
    }
    if (typeof value === "object" && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, neutral(item)]));
    }
    return value;
}

function renderAddresses(render: Render, row: Row, name: string): Address[] {
    const value = render(row);

    if (/[\r\n]/.test(value)) {
        throw new Error(`line break in ${name}`);
    }

    const addresses = parseAddresses(value);

    if (addresses.length !== parseAddresses(String(render(neutral(row) as Row, NEUTRAL_OPTIONS))).length) {
        throw new Error(`the data changes the number of addresses in ${name}: ${value}`);
    }

    const bad = addresses.find(({ address }) => !isAddress(address));

    if (bad || addresses.length === 0) {
        throw new Error(`not an address in ${name}: ${value}`);
    }

    return addresses;
}

/**
 * Prepare a template. The result makes one message of each row, and throws an
 * error that names the row if it cannot. With `rows`, the names in the template
 * are checked against all of them first.
 */
export function compileTemplate(
    source: string,
    htmlSource?: string,
    rows?: Row[]
): (row: Row, index: number) => Message {
    const used: Use[] = [];
    const { headers, body } = splitTemplate(source);
    const text = compile(body, "text template", used, { noEscape: true });
    const html = htmlSource === undefined ? undefined : compile(htmlSource, "HTML template", used);
    const fields = [...headers].map(
        ([name, value]) => [name, compile(value, `${name} header`, used, { noEscape: true })] as const
    );

    if (rows) {
        checkUsed(used, rows);
    }

    return (row, index) => {
        try {
            const message: Message = { from: [], text: text(row), html: html?.(row) };

            for (const [name, render] of fields) {
                if (name === "subject") {
                    message.subject = render(row).replace(/\s*[\r\n]+\s*/g, " ");
                } else {
                    message[ADDRESS_HEADERS[name as AddressHeader]] = renderAddresses(render, row, name);
                }
            }

            return message;
        } catch (err: any) {
            throw rowError(index, err.message);
        }
    };
}
