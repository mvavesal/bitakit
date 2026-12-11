# @bitakit/data — guide for agents

> For agents building an app or a plugin with this package (it ships in
> `node_modules/@bitakit/data`). To change the package itself, follow the repository's own
> AGENTS.md instead.

Every plugin brings its own tables. A module (the app's `src/`, a plugin folder or a plugin
package) puts its models in `server/models/<name>.zmodel` (ZModel, ZenStack 3). `bitakit generate`
joins the model files of every module in the build into one schema and writes the typed client
files to `src/bitakit.gen.data/`. `bitakit-data migrate` creates and changes the tables.

## A plugin with a table

```zmodel
// src/plugins/notes/server/models/note.zmodel
model Note {
  id        String   @id @default(uuid())
  ownerId   String
  title     String
  createdAt DateTime @default(now())

  @@owner(ownerId) // the rows of an organization: nobody else's request reaches them
}
```

```ts
// src/plugins/notes/server/actions/list.ts
import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { database } from '@bitakit/data';

export default defineAction({
  access: 'organization',
  execute: ({ ctx, services }) => getService(services, database).as(ctx).note.findMany(),
});
```

No `where: { ownerId }` and no `ownerId` on create: the database of a request holds only the rows
of that request, and a new row gets its owner by itself.

## Whose rows a table holds

One line in the model says it. The app's build writes the access rule from it; a model file never
writes `@@allow`, `@@deny` or `auth()` itself.

| Line in the model  | The table holds                 | A request reaches                     |
| ------------------ | ------------------------------- | ------------------------------------- |
| none               | rows shared by the whole app    | every row                             |
| `@@owner(ownerId)` | the rows of an owner            | the rows of its owner                 |
| `@@person(userId)` | a person's own rows             | the rows of its signed-in person      |
| both               | a person's rows inside an owner | the rows where both are the request's |
| `@@server`         | what only the server holds      | nothing: only `.trusted` code         |

- The owner is the request's active organization, unless the app says otherwise
  (`defineDatabase(schema, dialect, { owner: (ctx) => … })`). A plugin never asks which it is.
- The field of a line is a required `String` without `@default`. Name it as you like.
- `getService(services, database)` gives three things:
  - `.as(ctx)`: the database of one request (`ctx` of an Action, an event listener or an
    interceptor). Find, count, update and delete see only the request's rows; a row of somebody
    else is "not found". A new row gets the owner and the person of the request; giving another
    one is refused, and so is moving a row to another owner or person. The typed query builder
    (`$qb`) follows the same rules. Raw SQL is refused.
  - `.trusted`: every row of every table, for server code that acts on its own (a job, a report
    over all owners). It sets the owner field itself; without it the insert fails.
  - `.removeOwner(id)` and `.removePerson(id)`: remove every row of one owner or person in every
    table with that line, in one transaction; they answer the number of rows per model. Call them
    when the app removes an organization or an account.
- `@@server` is for rows no request may ever read or write through its own database: sessions,
  password hashes, tokens, keys. The line takes no field and stands alone. A request finds no row
  and cannot create one, whoever is signed in; server code that acts on its own uses `.trusted`
  and decides itself what it hands out. A table that points at a `@@server` table carries the
  line too.
- A request without an organization has no owner rows, and a request nobody signed in to has no
  person rows: it finds nothing and cannot create.
- A table that points at a table with a line (`@relation(fields: …)`) carries the same line.
  Generation stops otherwise, because its rows would be shared by everybody.
- A table with `@@owner` points only at tables with `@@owner`. An app may keep each owner's rows
  in a place of their own (KnightCMS: one database schema per workspace), and a relation cannot
  lead out of it. Keep the id of a shared row as a plain field.
- A unique key of an owner's table starts with the owner field (`@@unique([ownerId, name])`), so
  two owners can use the same name.
- The rules live in the database client, not in the database: other programs that open the
  database see everything.

## Set up an app once

```ts
// src/server/services/database.ts
import { defineDatabase } from '@bitakit/data/server';
import { sqlite } from '@bitakit/data/sqlite'; // or: import { postgres } from '@bitakit/data/postgres'
import { schema } from '@/bitakit.gen.data';

export default defineDatabase(schema, sqlite());
```

Install the driver the app uses (`better-sqlite3` or `pg`). Then:

```bash
npx bitakit-data migrate           # development: write a migration for what changed and apply it
npx bitakit-data migrate deploy    # production: apply the migrations that are not in the database yet
npx bitakit-data migrate status
```

Commit `db/migrations/` and `db/tables.lock.json`. `src/bitakit.gen.data/` is generated: never edit
or commit it.

## Rules

- A model file holds models, enums and types only: no `datasource` or `plugin` block. The
  connection belongs to the app.
- Related models go in one file. A file that uses a model, enum or type of another file of the
  same `server/models/` folder imports it (`import "./pack"`); no other import is allowed.
- Names are unique in an app. Two files that declare the same model, enum or type stop generation;
  the message names both files.
- Relations have three cases:
  - Inside one plugin: real relations (`@relation`, `onDelete: Cascade`). A plugin is one unit.
  - To the owner of a row (a person, an organization, the app's own grouping such as a workspace):
    a plain id field (`ownerId String`) with its line (`@@owner(ownerId)`, `@@person(userId)`),
    never a relation. The owner differs per app.
  - To a table of another plugin or of the app: a plain id field. The two meet through services
    and events. Generation stops and names the field when a model points at anything its own
    model files do not declare.
- Tables only grow. `bitakit-data migrate` refuses a change that removes or renames a table or a
  column or changes a column's type, and writes nothing. `--allow-removal` accepts it on purpose.
  When the table or column still holds data, the database tool also asks a person to confirm, so
  that run needs a terminal.
- A switched-off plugin keeps its tables and its data.
- Which database: `DATABASE_PROVIDER` (`sqlite`, `postgresql`, `mysql`), else the scheme of
  `DATABASE_URL`, else a SQLite file at `.data/app.db`. Both are read from the environment, then
  from `.env.local` and `.env`.
- Which rows a request reaches is the model's line (above). Who may call an operation at all
  stays the operation's `access` rule and the app's roles.
- A plugin package runs `bitakit-data generate` before `bitakit build`, so its code is typed
  against its own tables; `bitakit build` ships `src/server/models/` as `dist/server/models/`.
- With pnpm also install `@zenstackhq/schema` and `@zenstackhq/plugin-policy` in the app: the
  generated files import the first, the joined schema names the second.

## An app with its own ZenStack schema

An app that already builds a ZenStack schema of its own (its own generator, several databases,
access rules) keeps it and takes only the plugins' model files from this package:

```ts
import {
  collectModels,
  modelImports,
  readModels,
  removals,
  ruledModels,
  writeModels,
} from '@bitakit/data/generate';

const sources = await collectModels(modules); // [{ id, directory, package? }]: the app, plugin folders, plugin packages
const { tables, files } = await readModels(sources, shownPath); // the same checks; throws and names the file
// The model files with the rules their @@owner / @@person lines stand for, in the words of the
// app's own auth type; written to `<folder>/models/<module>/…`.
const ruled = ruledModels(files, () => ({ owner: 'auth().organizationId', person: 'auth().id' }));
const lines = modelImports(await writeModels(folderOfTheSchema, ruled), folderOfTheSchema); // `import "…"` lines
const lost = removals(previousTables, tables); // not empty: a table or column would be lost
```

- `tables[<table>].rowOwner` / `.rowPerson` (`{ field, column }`) say whose rows a table holds.
  `tables[<table>].server` is `true` for a `@@server` table; its ruled model denies every request.
- The app's schema must switch the policy plugin on and declare its auth type; the model files
  never contain `@@owner` once ruled, only standard ZModel.

- Switch this package's own generation step off: `packages: { '@bitakit/data': false }` in
  `bitakit.config.ts`. Otherwise a second client is written to `src/bitakit.gen.data/`.
- Provide the `database` contract of `@bitakit/data` with the app's own clients and register its
  schema type (`declare module '@bitakit/data' { interface DataRegister { schema: typeof schema } }`),
  so plugins that bring tables find the database the same way as in every app:
  `dataAccess(schema, { trusted, as: (ctx) => policyClient.$setAuth(…) })` of
  `@bitakit/data/server` builds it and adds `removeOwner` / `removePerson`.
- Migrations, the record of the tables and the removal check are then the app's own business.

## Checks

- `npx bitakit generate` names a wrong model file and why.
- `npx bitakit-data migrate status` says which migrations are applied.
