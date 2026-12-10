# @bitakit/admin-api consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

The operator of an app (you, not a customer) runs an admin app of their own: a second server
that lists organizations, changes plans, blocks an account. This package is the channel between
the two: the admin app signs each call, the product app proves it and runs it. No person,
session or API key of the product app is part of it, and the admin app never reads the product
app's tables.

It is a library, not a plugin: both apps install it, nothing is discovered.

## The product app

1. The secret: `BITAKIT_ADMIN_SECRET` in the server env of both apps, at least 32 characters
   (`openssl rand -hex 32`). Without it every admin call is refused.
2. The route:

   ```ts
   // src/app/api/admin/[name]/route.ts
   import { adminHandler } from '@bitakit/admin-api/server';
   import { server } from '@/bitakit.gen.server';

   export const { POST } = adminHandler(server);
   ```

3. An admin call is an ordinary private operation in a plugin's `server/actions/admin/` folder
   (id `<plugin>.admin.<name>`); the admin app calls it as `<plugin>.<name>`:

   ```ts
   // src/plugins/notes/server/actions/admin/overview.ts
   import { assertAdminCall } from '@bitakit/admin-api/server';
   import { defineAction } from '@bitakit/core/server';

   export default defineAction({
     access: 'user',
     execute: ({ ctx, services }) => {
       assertAdminCall(ctx); // first line, always
       return { notes: 42 };
     },
   });
   ```

   Never `expose: true`: the route refuses an exposed operation and logs it. The operation runs
   as the system caller `admin` (`ctx.user.id` is `system:admin`), without an organization, so
   it reads with `database.trusted` and names every owner itself.

`@bitakit/better-auth/data` brings the directory for such calls: `signInDirectory(services)`
with `organizations({ q, skip, take })`, `organization(id)` and `users({ q, skip, take })`.

## The admin app

```ts
import { adminClient } from '@bitakit/admin-api';

const admin = adminClient({ url: 'https://app.example.com/api/admin' });
const { items } = await admin.call('directory.organizations', { q: 'acme' });
```

Server code only: it holds the secret. A refused or failed call throws `AdminCallError`
(`status`, `code`). Who may open the admin app is the admin app's own sign-in.

## The proof

`x-admin-timestamp` (Unix seconds) and `x-admin-signature`: hex HMAC-SHA256 with the secret
over `<timestamp>.<call name>.<raw body>`. The name is signed, so a signed read never replays as
a write; a call older than five minutes is refused. A missing secret, a wrong one, an old call,
an unknown name and an operation outside an `admin/` folder all answer the same 404.

## Limits

- One secret for everything: whoever holds it may make every admin call. Keep it in the two
  servers' env only, and rotate it by setting a new one in both.
- No screen: the admin app is yours to build.
