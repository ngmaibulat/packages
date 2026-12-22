//drizzle-kit runs outside Next and loads .env, but not .env.local. The same ??
//default as in src/db/index.ts stands in for a missing file - see the note there.
export default function genDrizzleConfig() {
    const tpl = `
import { defineConfig } from "drizzle-kit";

export default defineConfig({
    schema: "./src/db/schema.ts",
    out: "./drizzle",
    dialect: "turso",
    dbCredentials: {
        url: process.env.DB_FILE_NAME ?? "file:./local.db",
        authToken: process.env.DB_AUTH_TOKEN,
    },
});
`;

    return tpl;
}
