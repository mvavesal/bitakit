# @bitakit/usage consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

How often something happened for an organization and how much of it: API calls, shared notes,
tokens, bytes. Counting costs a request nothing (no I/O, no await); the totals are written every
few seconds into one table, `UsageHour` (needs `@bitakit/data`).

## A plugin counts

```ts
import { getService } from '@bitakit/core';
import { usage } from '@bitakit/usage';

getService(services, usage).record({
  ownerId: ctx.organization.id,
  meter: 'notes.shared', // what is counted: `<plugin>.<what>`
  place: workspaceId, // optional: a part of the organization (the inbox's word)
  subject: noteId, // optional: one more key inside it
  amount: 1200, // optional: how much (milliseconds, tokens, bytes)
  outcome: 'ok', // or 'refused' (the caller's fault) | 'failed' (ours)
});
```

Never put a person, an address, a path or a body into `meter`, `place` or `subject`.

## Counted by itself

Every server operation an API key calls is counted as meter `api` (subject: the key, amount: the
call's duration in milliseconds). In `bitakit.config.ts`:
`configOverrides: { usage: { count: 'all' } }` also counts people's calls as meter `app`;
`'none'` switches it off.

## Asking

- A plan's ceiling: `await getService(services, usage).total(ownerId, 'api', startOfMonth)`
  answers `{ count, refused, failed, amount }`. Trusted: name the owner yourself. It is up to a
  few seconds behind what other server processes counted, so a ceiling is not exact to the call.
- A chart: operation `usage.days` (permission `usage: ['read']`; publish it in
  `bitakit.config.ts`), input `{ meter?, days?: 1–90, zone?: 'Europe/Berlin' }`, answers
  `{ meters: [{ meter, days: [{ day, count, refused, failed, amount }], total }] }` for the
  member's organization.
- `cleanup(days = 400)` removes old hours; call it from a scheduled job.

## Limits

- Hours, not single events: for a log of what happened use `@bitakit/audit`.
- A process that is killed loses what it counted in its last seconds.
- Numbers stop at two billion per hour and combination.
- No screen yet.
