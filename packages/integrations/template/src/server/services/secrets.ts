import { defineSecrets } from '@bitakit/secrets/server';

/**
 * Seals the keys and tokens this app stores. A deployed app reads the key from
 * BITAKIT_SECRETS_KEY and does not start without it; in development one is made in `.data/`.
 */
export default defineSecrets();
