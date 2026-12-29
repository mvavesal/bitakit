# @bitakit/jobs consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

A job is work that follows a change and must not be lost: send the email for the saved order,
call the customer's webhook, make the image sizes of an upload. The job is written as a row of
the table `Job` in the same transaction as the change: both are kept, or neither. A worker runs it
afterwards. A failed job is tried again later; a job a stopped or crashed server left behind is
taken over when its lease has run out (60 seconds).

Use `@bitakit/scheduler` instead for work that starts by the clock (every night, once at a date).
A scheduled task may add jobs.

## Composition

Install the package beside `@bitakit/data`; it is server-only. Discovery installs the plugin
(ID `jobs`) from the package metadata and with it the file kind `jobs`. The plugin brings its
table: run `npx bitakit-data migrate` after installing it. The queue is the service `jobs.queue`:

```ts
import { getService } from '@bitakit/core';
import { database } from '@bitakit/data';
import { jobs } from '@bitakit/jobs';

const queue = getService(services, jobs);
```

A host without discovery passes the plugin's server half and its job definitions as
`contributions: { jobs: [{ id: 'notes.remind', definition }] }`.

## A job is a file

`server/contributions/jobs/<name>.ts` in a plugin, default export `defineJob({ input?, retry?,
long?, execute })`. Its name is `<plugin>.<file>` (`notes.remind`). A helper file in that folder starts
with `-`.

```ts
import { defineJob, GiveUp } from '@bitakit/jobs';
import { z } from 'zod';

export default defineJob({
  input: z.object({ noteId: z.string() }),
  retry: { attempts: 6, delayMs: 30_000, factor: 4, capMs: 6 * 3600_000 },
  execute: async ({ input, job, services, signal }) => {
    const note = await getService(services, database).trusted.note.findFirst({
      where: { id: input.noteId, ownerId: job.owner },
    });
    if (!note) throw new GiveUp('The note no longer exists.');
    await send(note, { deliveryId: job.id, signal });
  },
});
```

Rules for `execute`:

- Return to finish the job. Throw to have it tried again later. Throw `GiveUp` when trying again
  cannot help: the job ends as dead at once. An input that does not fit `input` ends it at once
  too.
- A job may run more than once: a try can fail after its work was done, and a job that takes
  longer than the lease (a minute) is started by a second worker unless it says `long: true`. Make
  the work safe to repeat. `job.id` is the same for every try: hand it to the receiver so it can
  tell a repeat.
- `long: true`: the worker holds the job for as long as it runs. Limit the time of whatever it
  waits for (a request, a model), because a job that hangs is held until its server stops.
- A job has no request. `job.owner` is the owner the row was added for; read with
  `database.trusted` and name the owner in every query. A setting has no value for a job
  (`settings.*.get()` throws): pass what the job needs as input.
- Keep the input small and plain (ids, not whole records, never a secret): it is stored as JSON.
- Stop when `signal` aborts (the server is stopping); the job is tried again. A `long` job's
  signal also aborts when its worker stood still for longer than the lease (a paused process) and
  another one has the job by now.

`retry` defaults to ten tries, 5 s · 2ⁿ apart, at most 10 minutes (`defaultRetry`). The wait after
try n is `delayMs · factor^(n-1)`, capped at `capMs`, give or take 20 %.

## Adding a job

`add(db, name, input?, options?)` writes the row and returns its id. `db` is the client the row
is written with: pass the transaction of the change (`tx`), so the job exists only if the change
does. With `database.as(ctx)` the owner is the request's organization and is filled in by itself;
a request without an organization cannot add a job. With `database.trusted` name the owner:
`{ owner }`.

Options:

- `key`: names the work. One row exists per owner, job and key, so adding the same key again
  fails. `addOnce(db, name, key, input?, options?)` adds only when no such row exists and answers
  whether it did: use it where the same work may be asked for twice (a repeated fan-out).
- `lane`: jobs of one lane run one after another, in the order they were added; a failed job
  holds up the rest of its lane until its next try, and no other lane. Without a lane, jobs run
  first and one at a time per worker pass. Give every slow or unreliable target its own lane (a
  webhook, a customer's server).
- `runAt`: not before this time. `attempts`: tries in all for this row, over the job's own rule.

Call `queue.kick()` after the transaction (never inside it, and without waiting for it in a
request) to run the job now instead of at the next look. `find(name, key, owner)` reads one job's
state and input; a typed name (`JobMap`, filled by generation) checks the input at compile time.

## The worker and its settings

The plugin looks for due jobs itself, every 5 seconds, in the server process, and removes
finished rows once a day. Its settings are this plugin's config: they go into `configOverrides`
under the plugin's ID, `configOverrides: { jobs: { pollMs: 2_000 } }` in `bitakit.config.ts` (or
in `createRuntime` for a manual host):

| Setting    | Default | Meaning                                                            |
| ---------- | ------- | ------------------------------------------------------------------ |
| `timer`    | `true`  | Look for due jobs on a timer. `false`: the app calls `drain()`     |
| `pollMs`   | `5000`  | Time between two looks                                             |
| `keepDays` | `30`    | Finished and dead rows older than this are removed; `0` keeps them |
| `leaseMs`  | `60000` | How long a worker holds a job before another may take it over      |
| `batch`    | `20`    | Rows read per look                                                 |
| `parallel` | `8`     | Lanes worked at the same time                                      |

A timer fires only while a server process lives. On serverless hosts set `timer: false` and let
the host's cron call a route that runs `await queue.drain()` until it answers `0`; `kick()` after
each change still runs new jobs right away while the request's process lives. An app that keeps
its owners' rows in several places (a schema per customer) also sets `timer: false` and calls
`drain()` once in each place. `removeFinished({ done, dead })` and `waiting(names)` are there for
such an app's own cleanup.

Several server processes may run at once: a row is taken with a compare-and-set, so each job runs
in one of them.

## Limits

- A job belongs to an owner. Work for the whole installation has no owner to name: use the
  scheduler, or add the job with `database.trusted` and an owner id of your own choosing.
- A job that runs longer than `leaseMs` may be started a second time. Split long work into several
  jobs, or say `long: true`.
- There is no screen for dead jobs yet. They stay in the table (`status = 'dead'`, `lastError`)
  until `keepDays` removes them.
- Rows of a job name no installed plugin declares are left alone, so switching a plugin off loses
  nothing; they run when the plugin is back.
- MySQL is not verified yet.
