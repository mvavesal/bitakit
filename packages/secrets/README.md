# @bitakit/secrets

Secrets at rest for BitaKit: a plugin seals what it stores but must never show again (tokens,
passwords, signing secrets) with the app's key.

- The app provides one secret box with one server service.
- A plugin seals a value for the row it belongs to and opens it only on the server.
- AES-256-GCM, with a key derived from the app's key (HKDF-SHA256). No database, no other package.

```bash
npm install @bitakit/secrets
```

```ts
// src/server/services/secrets.ts
import { defineSecrets } from '@bitakit/secrets/server';

export default defineSecrets();
```

In development the server makes a key once and keeps it in `.data/secrets-key` (keep `.data/` out of
Git). A live server needs its own and does not start without it:

```bash
# generate once, keep for the life of the data
BITAKIT_SECRETS_KEY="$(openssl rand -base64 48)"
```

```ts
// in a plugin's server code
import { getService } from '@bitakit/core';
import { secrets } from '@bitakit/secrets';

const sealed = getService(services, secrets).seal(password, `mail:${organizationId}:${id}`);
```

The rules and what happens without a key are in [AGENTS.md](./AGENTS.md).
