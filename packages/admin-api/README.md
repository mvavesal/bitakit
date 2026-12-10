# @bitakit/admin-api

A signed channel between the operator's own admin app and a BitaKit product app.

```ts
// product app: src/app/api/admin/[name]/route.ts
import { adminHandler } from '@bitakit/admin-api/server';
import { server } from '@/bitakit.gen.server';

export const { POST } = adminHandler(server);
```

```ts
// admin app (server code)
import { adminClient } from '@bitakit/admin-api';

const admin = adminClient({ url: 'https://app.example.com/api/admin' });
await admin.call('directory.organizations', { q: 'acme' });
```

Both servers hold `BITAKIT_ADMIN_SECRET`. Each call is an HMAC-signed POST; the product app runs
it as a private operation of an `admin/` folder (`<plugin>.admin.<name>`) that starts with
`assertAdminCall(ctx)`. No person, session or API key is part of it. See `AGENTS.md`.
