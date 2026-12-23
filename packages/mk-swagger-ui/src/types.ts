/**
 * TypeScript declarations from an OpenAPI document's `components.schemas`.
 *
 * Whatever is not recognised becomes `any`: a declaration that is too wide is
 * a nuisance, one that is wrong or does not compile is a bug.
 */

/** The parts of a schema this generator reads. `true` accepts anything. */
export type Schema = boolean | SchemaObject;

export interface SchemaObject {
    type?: string | string[];
    $ref?: string;
    nullable?: boolean;
    enum?: unknown[];
    const?: unknown;
    items?: Schema;
    properties?: Record<string, Schema>;
    required?: string[];
    additionalProperties?: Schema;
    allOf?: Schema[];
    oneOf?: Schema[];
    anyOf?: Schema[];
}

/** One entry of a schema's `properties` map. */
export type SchemaProperty = Schema;

/** The slice of an OpenAPI document this generator reads. */
export interface OpenApiDocument {
    components?: {
        schemas?: Record<string, Schema>;
    };
}

const SCHEMAS = "#/components/schemas/";

/** Names that cannot be declared, or that would shadow a type we write. */
const RESERVED = new Set(
    `any unknown never void null undefined string number boolean bigint symbol object
     Array Record break case catch class const continue debugger default delete do else
     enum export extends false finally for function if import in instanceof new return
     super switch this throw true try typeof var while with implements interface let
     package private protected public static yield await type`.split(/\s+/)
);

const IDENTIFIER = /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u;

/** How the name of a schema is written in TypeScript, by its name in the document. */
type Names = Map<string, string>;

/**
 * The schema name at the end of a JSON pointer.
 *
 * `#/components/schemas/Pet` -> `Pet`
 */
export function typeByRef(ref: string | undefined): string {
    if (!ref) {
        return "";
    }

    const last = ref.slice(ref.lastIndexOf("/") + 1);
    let decoded = last;

    try {
        decoded = decodeURIComponent(last);
    } catch {
        // A literal `%`, then.
    }

    return decoded.replaceAll("~1", "/").replaceAll("~0", "~");
}

/** A valid, unreserved identifier for a schema called `name`. */
function identifier(name: string): string {
    let id = name.replace(/[^\p{ID_Continue}$]/gu, "_");

    if (!IDENTIFIER.test(id) || RESERVED.has(id)) {
        id = `_${id}`;
    }

    return id;
}

/** `foo.Bar` becomes `foo_Bar`, or `foo_Bar_2` if the document has that too. */
function nameSchemas(schemas: string[]): Names {
    const names: Names = new Map();
    // Schemas that can keep their name do, whatever comes before them.
    const taken = new Set(schemas.filter((name) => identifier(name) === name));

    for (const name of schemas) {
        const base = identifier(name);
        let id = base;

        if (id !== name) {
            for (let n = 2; taken.has(id); n++) {
                id = `${base}_${n}`;
            }
            taken.add(id);
        }

        names.set(name, id);
    }

    return names;
}

/** OpenAPI primitive -> TypeScript primitive, `any` for everything else. */
export function mapType(type: string | undefined): string {
    const mapping: Record<string, string> = {
        integer: "number",
        number: "number",
        string: "string",
        boolean: "boolean",
        null: "null",
    };

    return type && Object.hasOwn(mapping, type) ? mapping[type] : "any";
}

function literal(value: unknown): string {
    if (typeof value === "bigint") {
        return "number";
    }

    return value === null || typeof value !== "object" ? JSON.stringify(value) : "any";
}

function union(types: string[]): string {
    const unique = [...new Set(types)];
    return unique.includes("any") ? "any" : unique.join(" | ");
}

/** The `{ ... }` of an object, indented to sit inside `indent`. */
function objectBody(
    properties: Record<string, Schema>,
    required: readonly string[],
    names: Names,
    indent: string
): string {
    const inner = `${indent}    `;
    let fields = "";

    for (const [field, schema] of Object.entries(properties)) {
        const key = IDENTIFIER.test(field) ? field : JSON.stringify(field);
        const optional = required.includes(field) ? "" : "?";
        fields += `\n${inner}${key}${optional}: ${schemaType(schema, names, inner)};`;
    }

    return `{${fields}\n${indent}}`;
}

/** The type for one of a schema's `type` values. */
function typeOf(type: string | undefined, schema: SchemaObject, names: Names, indent: string) {
    if (type === "array" || (!type && schema.items !== undefined)) {
        return `Array<${schemaType(schema.items ?? true, names, indent)}>`;
    }

    if (isObject(schema.properties) && (type === "object" || !type)) {
        return objectBody(schema.properties, list(schema.required), names, indent);
    }

    const extra = schema.additionalProperties;

    if (typeof extra === "object" && (type === "object" || !type)) {
        return `Record<string, ${schemaType(extra, names, indent)}>`;
    }

    return mapType(type);
}

/** The document is not checked, so any part of it can be anything. */
function isObject(value: unknown): value is Record<string, any> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function list<T>(value: T[] | undefined): T[] {
    return Array.isArray(value) ? value : [];
}

/** Schemas being written, from the outermost in. */
const open = new Set<object>();

/** The TypeScript type of a schema. */
function schemaType(schema: Schema, names: Names, indent: string): string {
    if (!isObject(schema)) {
        return schema === false ? "never" : "any";
    }

    // A YAML alias can put a schema inside itself.
    if (open.has(schema)) {
        return "any";
    }

    open.add(schema);

    try {
        return objectType(schema, names, indent);
    } finally {
        open.delete(schema);
    }
}

function objectType(schema: SchemaObject, names: Names, indent: string): string {
    const nullable = (type: string) => (schema.nullable ? union([type, "null"]) : type);

    if (typeof schema.$ref === "string" && schema.$ref) {
        const name = typeByRef(schema.$ref);
        const known = names.get(name);

        // Another document, or something other than a schema.
        if (names.size > 0 && (!known || !schema.$ref.startsWith(SCHEMAS))) {
            return "any";
        }

        return nullable(known ?? name);
    }

    if (schema.const !== undefined) {
        return nullable(literal(schema.const));
    }

    if (Array.isArray(schema.enum) && schema.enum.length > 0) {
        return nullable(union(schema.enum.map(literal)));
    }

    // Everything that applies at once: the parts of allOf, one choice each from
    // oneOf and anyOf, and what the schema says itself.
    const parts: string[] = list(schema.allOf).map((part) => schemaType(part, names, indent));

    for (const choices of [list(schema.oneOf), list(schema.anyOf)]) {
        if (choices.length) {
            parts.push(union(choices.map((part) => schemaType(part, names, indent))));
        }
    }

    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    parts.push(union(types.map((type) => typeOf(type, schema, names, indent))));

    // `any` would swallow the parts that do say something.
    const known = parts.filter((part) => part !== "any");

    if (known.length < 2) {
        return nullable(known[0] ?? "any");
    }

    return nullable(known.map((part) => (part.includes(" | ") ? `(${part})` : part)).join(" & "));
}

/**
 * Render one `export interface` block. Properties not in `required` are
 * optional; without the list, all of them are required.
 */
export function getInterface(
    name: string,
    properties: Record<string, SchemaProperty> = {},
    required: readonly string[] = Object.keys(properties)
): string {
    return `export interface ${name} ${objectBody(properties, required, new Map(), "")}\n`;
}

/** Render a declaration for every schema in `components.schemas`. */
export function getInterfaces(doc: OpenApiDocument): string {
    const schemas = doc.components?.schemas;

    if (!isObject(schemas)) {
        return "";
    }

    const names = nameSchemas(Object.keys(schemas));

    return Object.entries(schemas)
        .map(([entity, schema]) => {
            const name = names.get(entity);
            const type = schemaType(schema, names, "");

            // An interface where that says the same, for its better messages.
            return type.startsWith("{") && isPlainObject(schema)
                ? `export interface ${name} ${type}\n`
                : `export type ${name} = ${type};\n`;
        })
        .join("\n");
}

function isPlainObject(schema: Schema): boolean {
    return (
        typeof schema === "object" &&
        !schema.nullable &&
        !Array.isArray(schema.type) &&
        !schema.allOf &&
        !schema.oneOf &&
        !schema.anyOf
    );
}
