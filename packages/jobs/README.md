# @bitakit/jobs

![BitaKit Background jobs. Work that survives a restart.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/jobs.webp)

Work that runs later and must not be lost: a job is written in the same database transaction as
the change it belongs to, and a worker runs it afterwards. A failed job is tried again with a
growing wait and ends as dead after its last try; a job a stopped server left behind is taken
over. The plugin brings its own table `Job` (`@bitakit/data`).

```ts
// src/plugins/notes/server/contributions/jobs/remind.ts  →  the job "notes.remind"
import { defineJob } from '@bitakit/jobs';
import { z } from 'zod';

export default defineJob({
  input: z.object({ noteId: z.string() }),
  execute: async ({ input, job }) => {
    // send the reminder; throw to have it tried again later
  },
});
```

```ts
// in a server Action
const db = getService(services, database).as(ctx);
const queue = getService(services, jobs);
await db.$transaction(async (tx) => {
  const note = await tx.note.create({ data: { text } });
  await queue.add(tx, 'notes.remind', { noteId: note.id });
});
void queue.kick();
```

See `AGENTS.md` for the rules a job must follow, the settings and the limits.
