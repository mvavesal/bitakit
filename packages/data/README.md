# @bitakit/data

Data models in plugin folders: every BitaKit plugin brings its own tables.

- A module puts its models in `server/models/<name>.zmodel` ([ZModel](https://zenstack.dev), ZenStack 3).
- `bitakit generate` joins the model files of the app, every plugin folder and every installed
  plugin package into one schema and writes a typed client to `src/bitakit.gen.data/`.
- `bitakit-data migrate` writes and applies the migrations. Tables only grow: a change that would
  remove or rename a table or column is refused.
- A model says in one line whose rows it holds: `@@owner(ownerId)` for an organization's rows,
  `@@person(userId)` for a person's own, `@@server` for what no request may reach (sessions,
  secrets). `getService(services, database).as(ctx)` is then the database of one request: it
  reaches only that request's rows, and a new row gets its owner by itself. `.trusted` holds
  everything, for server code that acts on its own.

BitaKit's core has no database layer and needs none. This package is optional: install it when a
plugin in your app keeps data.

```bash
npm install @bitakit/data better-sqlite3
```

```ts
// src/server/services/database.ts
import { defineDatabase } from '@bitakit/data/server';
import { sqlite } from '@bitakit/data/sqlite';
import { schema } from '@/bitakit.gen.data';

export default defineDatabase(schema, sqlite());
```

```bash
npx bitakit-data migrate
```

The full guide, with the rules for model files, is in [AGENTS.md](./AGENTS.md).

ZenStack's command line is run with its usage reporting off (`DO_NOT_TRACK=1`) unless you set that
variable yourself.
