# @bitakit/webhooks

![BitaKit Webhooks. Events sent, signed, and retried.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/webhooks.webp)

Webhooks for BitaKit apps: an organization has the app's events sent to its own addresses,
signed, retried and recorded.

```bash
npm install @bitakit/webhooks @bitakit/jobs @bitakit/secrets
npx bitakit setup @bitakit/webhooks
npx bitakit-data migrate
```

The setup publishes its operations, grants `webhooks` to owner and admin and adds the app's secret
box (`src/server/services/secrets.ts`).

```ts
// <plugin>/server/contributions/webhook-events/shared.ts
import { defineWebhookEvent } from '@bitakit/webhooks';

export default defineWebhookEvent({
  label: 'A note was shared',
  on: { operation: 'notes.share' },
  build: ({ input, ctx }) =>
    ctx?.organization
      ? { organizationId: ctx.organization.id, data: { title: input.title } }
      : null,
});
```

Each delivery is a job of `@bitakit/jobs` (tried again for about a day), signed with the
webhook's own secret (HMAC-SHA256, kept sealed by `@bitakit/secrets`) and sent only to public
`https` addresses. Managing needs the permission `webhooks: ['manage']`; the operations are
`webhooks.*`. `@bitakit/webhooks/delivery` exports the signing, the address guard and the
bounded POST on their own.

This package has no screen yet. See `AGENTS.md` for the details.
