import { defineService } from '@bitakit/core/server';
import { secrets } from '../index.js';
import { createSecretBox, type KeyLabels } from './box.js';

export { secrets, SecretBoxError, type SecretBox } from '../index.js';
export { createSecretBox, type KeyLabels } from './box.js';

/** The shortest key `defineSecrets` accepts: 32 characters, as `openssl rand -base64 32` gives more than. */
const shortest = 32;

/**
 * The app's secret box service: put it in `src/server/services/secrets.ts`.
 *
 * ```ts
 * import { defineSecrets } from '@bitakit/secrets/server';
 *
 * export default defineSecrets();
 * ```
 *
 * The key is `BITAKIT_SECRETS_KEY` (generate one with `openssl rand -base64 48` and keep it for
 * the life of the data: with another key nothing sealed before opens). `key` hands in a key from
 * elsewhere (a secret manager); `labels` is only for values sealed before the app used this
 * package. Without a key, or with one shorter than 32 characters, the server refuses to start and
 * names the variable: a box with a guessable key would only look safe.
 */
export function defineSecrets(options: { key?: string; labels?: KeyLabels } = {}) {
  return defineService(
    () => {
      const key = options.key ?? process.env.BITAKIT_SECRETS_KEY ?? '';
      if (key.length < shortest)
        throw new Error(
          key
            ? `The secrets key is too short: it needs at least ${shortest} characters (openssl rand -base64 48).`
            : 'BITAKIT_SECRETS_KEY is not set. Generate one with "openssl rand -base64 48", put it in the environment and keep it: with another key nothing sealed before opens.',
        );
      return createSecretBox(key, options.labels);
    },
    { provides: secrets },
  );
}
