import { defineContract } from '@bitakit/core';

/** Seals and opens what a plugin stores but must never show again: tokens, passwords, signing secrets. */
export type SecretBox = {
  /**
   * Encrypts `plain`. `context` names the row the value belongs to (for example
   * `"mail:<organizationId>:<connectionId>"`) and is bound to the result, so a sealed value copied
   * into another row does not open. The result is text: `v1.<iv>.<ciphertext>.<tag>` (base64url).
   */
  seal(plain: string, context: string): string;
  /**
   * Decrypts a value sealed for the same context. Throws `SecretBoxError` for anything else:
   * changed text, another context, another key, an unknown format.
   */
  open(sealed: string, context: string): string;
};

/** A sealed value that cannot be opened (another key, changed text, wrong row). Never carries the value. */
export class SecretBoxError extends Error {
  constructor(message = 'Secret not readable – please renew it') {
    super(message);
    this.name = 'SecretBoxError';
  }
}

/**
 * The app's secret box. The app provides it with one server service
 * (`src/server/services/secrets.ts`: `export default defineSecrets()`); a plugin seals with it:
 * `getService(services, secrets).seal(token, context)`. A plugin that can work without sealing
 * asks with `findService` and says that encrypted storage is not available when there is none.
 */
// Not `secrets.box`: the app's own file is `services/secrets.ts`, and a key may not lie under a service.
export const secrets = defineContract('secret-box').of<SecretBox>();
