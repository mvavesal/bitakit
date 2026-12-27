# @bitakit/audit consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

The log of an organization: what happened and who did it. One row per event, only ever added,
kept in the plugin's own table `AuditEvent`. The plugin an event is about says which of its
operations are worth a row; nothing else in the app calls the log for it.

## Composition

Install the package beside `@bitakit/data`. Discovery installs the plugin (ID `audit`) from the
package metadata and with it the file kind `audit-events`. The plugin brings its table: run
`npx bitakit-data migrate` after installing it. It declares the permission `audit: ['read']`;
grant it in `src/roles.ts` to the roles that may read the log, and let the browser call the
operations in `bitakit.config.ts`: `server: { publish: ['audit.*'] }`.
`npx bitakit setup @bitakit/audit` writes both, for owner and admin; an app created with the
package has them.

## An event is a file

`server/contributions/audit-events/<name>.ts` in a plugin, default export `defineAuditEvent`.
Its action is `<plugin>.<file>` (`notes.shared`).

```ts
import { defineAuditEvent } from '@bitakit/audit';

export default defineAuditEvent({
  label: 'Note shared',
  on: { operation: 'notes.share' },
  build: ({ input, result, ctx }) => ({
    subject: { type: 'note', id: result.id, name: input.title },
  }),
});
```

- It is recorded after the operation succeeded, for the organization of its request; who did it
  (a person, an API key, the system) comes from the request. An operation without an
  organization (`access: 'user'` or `'public'`) writes nothing.
- `build` may answer `null` (this call is not worth a row). Without `build` the action alone is
  kept. A file that throws is logged by its action; the operation is never undone.
- `data` holds names, ids and the names of changed fields. Never values, never an address,
  never a secret. More than 8 KB is not kept.

## From code

```ts
import { audit } from '@bitakit/audit';

await database.as(ctx).$transaction(async (tx) => {
  await tx.note.delete({ where: { id } });
  await getService(services, audit).record(ctx, { action: 'notes.removed', subject }, tx);
});
```

Pass the transaction of the change so both are kept or neither. Work no request did (a job, a
webhook) uses `recordAs({ ownerId, actor? }, event)`.

## Reading

`audit.list` (`{ filter: { action, actorId, subjectType, subjectId, days }, sort, page,
pageSize }`) answers the events of the active organization; `audit.actions` the actions plugins
declared, for a filter. Both need the permission `audit: ['read']`.

## Limits

- This package has no screen yet. The operations are what a screen would call.
- `cleanup(days)` removes events older than a year; nothing calls it by itself. Call it from a
  scheduled task.
- Rows can be read by server code of every plugin through the organization's database. Nothing
  of the package changes or removes a row except `cleanup` and the organization's own removal.
