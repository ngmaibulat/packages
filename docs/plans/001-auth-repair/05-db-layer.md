# Database layer

**Decision proposed:** keep knex for this release. If we change later, move to plain `mysql2`,
not Drizzle.

The package has one table and a handful of simple queries, and knex runs them correctly.
Changing library would fix none of the open findings, and would delay the ones that matter.

| Option | For | Against |
|---|---|---|
| **knex** (now) | Works; creates the table at runtime | CommonJS, which caused the import bug; mostly unused here |
| **`mysql2` only** | One dependency fewer; already installed | Hand-written SQL, including the table definition |
| **Drizzle** | Strong types; good for larger schemas | `auth init` needs raw SQL or shipped migrations, since Drizzle does not create tables from its schema at runtime |
| **Kysely** | Typed queries; has a runtime schema builder | Another dependency for very few queries |

## Later: move to `mysql2`

Once the tests exist, this is a contained change:

1. Add a second `UserStore` built on `mysql2/promise`, using `?` placeholders throughout
2. Copy the table definition from `SHOW CREATE TABLE users`, leaving out the collation, which
   depends on the server
3. Run `test:db` against both stores
4. Switch over, then remove knex

Existing `users` tables must keep working unchanged.

## When to reconsider Drizzle or Kysely

- `auth` grows several related tables, such as roles, sessions or audit logs
- The schema starts changing between releases and needs migrations
- PostgreSQL or SQLite becomes a real requirement
- Another package needs to share the schema and its types
