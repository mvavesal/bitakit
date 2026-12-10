import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { SecretBoxError, type SecretBox } from '../index.js';

/**
 * The two fixed texts the key is derived with, next to the secret. They are not secret, but they
 * are part of the key: another text gives another key, and everything sealed before stops opening.
 */
export type KeyLabels = { readonly salt: string; readonly info: string };

const defaultLabels: KeyLabels = { salt: 'bitakit', info: 'secrets/v1' };
const version = 'v1';
const b64 = (value: Buffer) => value.toString('base64url');
const decode = (value: string) =>
  /^[A-Za-z0-9_-]*$/.test(value) ? Buffer.from(value, 'base64url') : null;

/**
 * A secret box keyed by `secret`: AES-256-GCM with a key derived once (HKDF-SHA256). The derived
 * key never leaves this closure. Server only.
 *
 * `labels` is only for values that were sealed before an app used this package: it passes the texts
 * its own code derived the key with, and those values keep opening. A new app leaves it out.
 */
export function createSecretBox(secret: string, labels: KeyLabels = defaultLabels): SecretBox {
  if (typeof secret !== 'string' || !secret) throw new Error('createSecretBox needs a secret.');
  const key = Buffer.from(hkdfSync('sha256', secret, labels.salt, labels.info, 32));
  return {
    seal(plain, context) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(Buffer.from(context, 'utf8'));
      const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      return [version, b64(iv), b64(ciphertext), b64(cipher.getAuthTag())].join('.');
    },
    open(sealed, context) {
      const parts = typeof sealed === 'string' ? sealed.split('.') : [];
      if (parts.length !== 4 || parts[0] !== version) throw new SecretBoxError();
      const [iv, ciphertext, tag] = parts.slice(1).map(decode);
      if (!iv || !ciphertext || !tag || iv.length !== 12 || tag.length !== 16)
        throw new SecretBoxError();
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
        decipher.setAAD(Buffer.from(context, 'utf8'));
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
      } catch {
        throw new SecretBoxError();
      }
    },
  };
}
