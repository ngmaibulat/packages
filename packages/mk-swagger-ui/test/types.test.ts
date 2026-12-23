import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";

import { getInterface, getInterfaces, mapType, typeByRef } from "@/types";

test("typeByRef takes the last segment of a JSON pointer", () => {
    assert.equal(typeByRef("#/components/schemas/Pet"), "Pet");
    assert.equal(typeByRef("Pet"), "Pet");
});

test("typeByRef answers empty for a missing ref", () => {
    assert.equal(typeByRef(undefined), "");
    assert.equal(typeByRef(""), "");
});

test("mapType maps the OpenAPI primitives", () => {
    assert.equal(mapType("integer"), "number");
    assert.equal(mapType("number"), "number");
    assert.equal(mapType("string"), "string");
    assert.equal(mapType("boolean"), "boolean");
});

test("mapType falls back to any", () => {
    assert.equal(mapType("object"), "any");
    assert.equal(mapType(undefined), "any");
});

test("getInterface renders primitive properties", () => {
    const code = getInterface("Owner", {
        id: { type: "integer" },
        email: { type: "string" },
    });

    assert.equal(
        code,
        ["export interface Owner {", "    id: number;", "    email: string;", "}", ""].join(
            "\n"
        )
    );
});

test("getInterface resolves a $ref to its type name", () => {
    const code = getInterface("Pet", {
        owner: { $ref: "#/components/schemas/Owner" },
    });

    assert.match(code, /owner: Owner;/);
});

test("getInterface renders an array of primitives", () => {
    const code = getInterface("Pet", {
        tags: { type: "array", items: { type: "string" } },
    });

    assert.match(code, /tags: Array<string>;/);
});

test("getInterface renders an array of $ref as the referenced type", () => {
    // The original ran the referenced name through the primitive mapping,
    // which turned every Array<Pet> into Array<any>.
    const code = getInterface("PetList", {
        items: { type: "array", items: { $ref: "#/components/schemas/Pet" } },
    });

    assert.match(code, /items: Array<Pet>;/);
});

test("getInterface falls back to any for a property with no type or ref", () => {
    const code = getInterface("Pet", { metadata: {} });

    assert.match(code, /metadata: any;/);
});

test("getInterface renders an empty body for a schema with no properties", () => {
    assert.equal(getInterface("Empty"), "export interface Empty {\n}\n");
});

test("getInterfaces renders every schema in the document", () => {
    const code = getInterfaces({
        components: {
            schemas: {
                Owner: { properties: { id: { type: "integer" } } },
                Pet: { properties: { name: { type: "string" } } },
            },
        },
    });

    assert.match(code, /export interface Owner \{/);
    assert.match(code, /export interface Pet \{/);
});

test("getInterfaces answers empty for a document with no schemas", () => {
    assert.equal(getInterfaces({}), "");
    assert.equal(getInterfaces({ components: {} }), "");
});

test("names that are not identifiers are quoted or replaced", () => {
    const code = getInterfaces({
        components: {
            schemas: {
                "foo.Bar": { type: "object", properties: { "first-name": { type: "string" } } },
                foo_Bar: { type: "object", properties: { x: { $ref: "#/components/schemas/foo.Bar" } } },
                string: { type: "integer" },
            },
        },
    });

    assert.match(code, /export interface foo_Bar_2 \{\n    "first-name"\?: string;/);
    assert.match(code, /export interface foo_Bar \{\n    x\?: foo_Bar_2;/);
    assert.match(code, /export type _string = number;/);
});

test("a document that is not valid still gives declarations", () => {
    const itself: Record<string, unknown> = { type: "object" };
    itself.properties = { again: itself, name: { type: "string" } };

    const schemas: any = {
        A: { type: "object", required: true, properties: { x: { type: "string", required: true } } },
        B: { allOf: { type: "string" }, oneOf: 5, anyOf: "x" },
        C: { $ref: 5 },
        D: { type: "object", properties: ["x"] },
        E: { type: 5, properties: null, items: null, additionalProperties: null },
        F: null,
        G: itself,
    };
    const code = getInterfaces({ components: { schemas } });

    assert.match(code, /interface A \{\n    x\?: string;/);
    for (const name of ["B", "C", "D", "F"]) assert.match(code, new RegExp(`type ${name} = any;`));
    assert.match(code, /interface G \{\n    again\?: any;\n    name\?: string;/);
    assert.equal(getInterfaces({ components: { schemas: ["x"] as any } }), "");
});

test("the declarations compile, and mean what the document says", () => {
    const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
    const code = getInterfaces({
        components: {
            schemas: {
                Pet: {
                    type: "object",
                    required: ["id"],
                    properties: {
                        id: { type: "integer" },
                        "nick-name": { type: "string" },
                        home: { type: "object", properties: { city: { type: "string" } } },
                        labels: { type: "object", additionalProperties: { type: "string" } },
                        grid: { type: "array", items: { type: "array", items: { type: "number" } } },
                        chip: { type: ["string", "null"] },
                        owner: { ...ref("Owner"), nullable: true },
                        elsewhere: { $ref: "other.yaml#/Pet" },
                    },
                },
                Owner: { type: "object", properties: {} },
                Pets: { type: "array", items: ref("Pet") },
                Size: { type: "string", enum: ["s", "m", 'l"'] },
                Dog: {
                    allOf: [ref("Pet"), { type: "object", required: ["bark"], properties: { bark: { type: "boolean" } } }],
                },
                Alias: ref("Pet"),
                Either: { oneOf: [ref("Size"), { type: "integer" }] },
                Free: { type: "object" },
                Anything: true,
            },
        },
    });

    const use = `
        const pet: Pet = { id: 1, "nick-name": "x", home: { city: "y" }, labels: { a: "b" }, grid: [[1]], chip: null, owner: null, elsewhere: 5 };
        const pets: Pets = [pet];
        const dog: Dog = { id: 1, bark: true };
        const alias: Alias = dog;
        const either: Either[] = ["s", 3];
        const free: Free = { a: 1 };
        // @ts-expect-error id is required
        const noId: Pet = {};
        // @ts-expect-error not a size
        const size: Size = "xl";
        // @ts-expect-error bark is required
        const mute: Dog = { id: 1 };
        export { pets, alias, either, free, noId, size, mute };`;

    const file = "generated.ts";
    const host = ts.createCompilerHost({});
    const read = host.getSourceFile.bind(host);
    host.getSourceFile = (name, target) =>
        name === file ? ts.createSourceFile(name, code + use, target) : read(name, target);
    const program = ts.createProgram([file], { strict: true, noEmit: true, types: [] }, host);
    const problems = ts
        .getPreEmitDiagnostics(program)
        .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));

    assert.deepEqual(problems, [], code);
});
