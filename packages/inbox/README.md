# @bitakit/inbox

Notifications for BitaKit apps: each person's notes inside an organization, topics that plugins
bring as files, and each person's choice of where they hear about them (in the app, by email).

```bash
npm install @bitakit/inbox
npx bitakit generate
npx bitakit-data migrate
```

```ts
// <plugin>/server/contributions/notification-topics/shared.ts
import { defineNotificationTopic } from '@bitakit/inbox';

export default defineNotificationTopic({
  label: 'A note was shared',
  defaults: ['app'],
  on: { operation: 'notes.share' },
  build: ({ ctx }) =>
    ctx?.organization
      ? {
          organizationId: ctx.organization.id,
          recipients: 'organization-managers',
          skip: ctx.user?.id,
          title: 'A note was shared',
          link: '/notes',
        }
      : null,
});
```

The plugin brings its own table (`Notification`). A request reads and marks only its own notes;
only trusted server code writes them. With `@bitakit/server-settings` each person chooses per
topic: in the app, by email, both or neither. With `@bitakit/email` system emails the email copy
goes out in the app's look.

Operations (`npx bitakit setup @bitakit/inbox` publishes them in `bitakit.config.ts`): `inbox.list`,
`inbox.unread`, `inbox.read`, `inbox.topics`.

This package has no screen yet (no bell, no settings page). See `AGENTS.md` for the details.
