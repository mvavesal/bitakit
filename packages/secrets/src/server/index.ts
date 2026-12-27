import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defineService } from '@bitakit/core/server';
import { secrets } from '../index.js';
import { createSecretBox, type KeyLabels } from './box.js';

export { secrets, SecretBoxError, type SecretBox } from '../index.js';
export { createSecretBox, type KeyLabels } from './box.js';

/** The shortest key `defineSecrets` accepts: 32 characters, as `openssl rand -base64 32` gives more than. */
const shortest = 32;

/**
 * The key of an app somebody develops: made once and kept in `.data/` beside the app's other
 * local data, so a new app seals values without set-up and still opens them after a restart.
 */
function developmentKey(): string {
  const file = path.join(process.cwd(), '.data', 'secrets-key');
  mkdirSync(path.dirname(file), { recursive: true });
  try {
    // `wx` never replaces a key, also when two processes of the dev server start together.
    writeFileSync(file, randomBytes(48).toString('base64url'), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  return readFileSync(file, 'utf8').trim();
}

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
 * names the variable: a box with a guessable key would only look safe. Only a dev server
 * (`NODE_ENV=development`) without a key makes its own, in `.data/secrets-key` (keep `.data/` out
 * of Git).
 */
export function defineSecrets(options: { key?: string; labels?: KeyLabels } = {}) {
  return defineService(
    () => {
      const given = options.key ?? process.env.BITAKIT_SECRETS_KEY;
      const key = given || (process.env.NODE_ENV === 'development' ? developmentKey() : '');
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
