# @bitakit/secrets — guide for agents

> For agents building an app or a plugin with this package (it ships in
> `node_modules/@bitakit/secrets`). To change the package itself, follow the repository's own
> AGENTS.md instead.

A plugin that stores a value it must never show again (an API token, an SMTP password, a webhook
signing secret) seals it with the app's secret box and stores only the sealed text. Server only.

## Set up (the app)

```ts
// src/server/services/secrets.ts
import { defineSecrets } from '@bitakit/secrets/server';

export default defineSecrets();
```

- The key is the environment variable `BITAKIT_SECRETS_KEY`: at least 32 characters, for example
  `openssl rand -base64 48`. Never commit it, never put it in `bitakit.config.ts` or a file in
  `src/configs/` (those reach the browser).
- Keep the key for the life of the data. With another key nothing sealed before opens; each value
  must then be entered again.
- With the service in the app but no key (or a short one), the server refuses to start and the
  error names the variable. Only a dev server (`NODE_ENV=development`) without a key makes one, once,
  in `.data/secrets-key`: keep `.data/` out of Git, and set a key of its own for a live server.
- `defineSecrets({ key })` takes the key from elsewhere, for example a secret manager.

## Use (a plugin)

```ts
import { findService, getService } from '@bitakit/core';
import { secrets, SecretBoxError } from '@bitakit/secrets';

const box = getService(services, secrets);
const sealed = box.seal(token, `integration:${organizationId}:${rowId}`); // store this text
const token = box.open(row.secret, `integration:${organizationId}:${row.id}`);
```

| What                                  | Does                                                    |
| ------------------------------------- | ------------------------------------------------------- |
| `box.seal(plain, context)`            | returns the text to store: `v1.<iv>.<ciphertext>.<tag>` |
| `box.open(sealed, context)`           | returns the value, or throws `SecretBoxError`           |
| `findService(services, secrets)`      | `undefined` when the app has no box                     |
| `createSecretBox(secret)` (`/server`) | a box without the service, for scripts and tests        |

## Rules

- `context` names the row: start it with your plugin's name and include the owner and the row's
  ID. A sealed value copied into another row then does not open. Use the same text to open.
- Open a value only where it is used (sending the mail, signing the request). Never return an
  opened value from an operation and never log it; show "set" or the last characters you stored
  separately.
- Catch `SecretBoxError` where a person can act on it and ask them to enter the value again. The
  error never carries the value.
- A plugin that works without sealing asks with `findService` and tells the person that encrypted
  storage is not available on this server. A plugin that needs it uses `getService`.
- Sealing is not hashing. A value you only compare (an API key, a password) is stored as a hash,
  not sealed.

## Values sealed before the app used this package

`createSecretBox(secret, { salt, info })` and `defineSecrets({ labels: { salt, info } })` take the
two fixed texts an app's own code derived its key with, so its stored values keep opening. They are
part of the key: never change them afterwards. A new app leaves them out.

The app can also provide the contract itself, when its key comes from its own set-up:

```ts
import { defineService } from '@bitakit/core/server';
import { createSecretBox, secrets } from '@bitakit/secrets/server';

export default defineService(() => createSecretBox(mySecret, myLabels), { provides: secrets });
```
