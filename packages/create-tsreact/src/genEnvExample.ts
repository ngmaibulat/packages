//Committed, unlike .env, which .gitignore covers. drizzle-kit loads .env and
//nothing else (checked with 0.31.11), hence the advice in the file. It exists to document
//the two variables rather than to be loaded - the app runs with neither set,
//see the ?? defaults in src/db/index.ts and drizzle.config.ts.
export default function genEnvExample() {
    const tpl = `
# Where the database lives. Defaults to a local sqlite file when unset, so
# nothing here is required to run the app.
#
#   local file   file:./local.db          (the default)
#   Turso        libsql://<db>.turso.io   (needs DB_AUTH_TOKEN too)
#
# Copy this file to .env, which is gitignored, before putting a real token in
# it. Not to .env.local: Next reads that one, but drizzle-kit does not, so
# "db:push" would quietly use the local file.

DB_FILE_NAME=file:./local.db
DB_AUTH_TOKEN=
`;

    return tpl;
}
