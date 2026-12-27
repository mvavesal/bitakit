# @bitakit/audit

![BitaKit Audit log. Who did what, and when.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/audit.webp)

The audit log for BitaKit apps: what happened in an organization and who did it, kept in the
app's own database.

```bash
npm install @bitakit/audit
npx bitakit generate
npx bitakit-data migrate
```

```ts
// <plugin>/server/contributions/audit-events/shared.ts
import { defineAuditEvent } from '@bitakit/audit';

export default defineAuditEvent({
  label: 'Note shared',
  on: { operation: 'notes.share' },
  build: ({ input }) => ({ subject: { type: 'note', name: input.title } }),
});
```

A plugin says which of its operations are worth a row; the row is written after the operation
succeeded, with who did it. Code that must keep the event with its change records it in the same
transaction (`record(ctx, event, tx)`). Reading needs the permission `audit: ['read']` and the
operations `audit.list` and `audit.actions`. `npx bitakit setup @bitakit/audit` grants the one to
owner and admin in `src/roles.ts` and publishes the others in `bitakit.config.ts`.

This package has no screen yet. See `AGENTS.md` for the details.
