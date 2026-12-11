import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Webhook signing. The canonical string is `${timestamp}.${rawBody}` (timestamp in Unix seconds); the
// signature is `v1=` + hex HMAC-SHA256 with the whole secret string (UTF-8) as key. Server only; the secret leaves the
// server once (when it is made or renewed) and is otherwise only held sealed (`@bitakit/secrets`).

export const webhookSecretPrefix = 'whsec_';
/** Receivers should refuse timestamps older than this (5 minutes). */
export const signatureTolerance = 300;
export const webhookUserAgent = 'BitaKit-Webhooks/1';
/** The start of the delivery's header names: `x-webhook-event`, `-delivery`, `-timestamp`, `-signature`. */
export const webhookHeaderPrefix = 'x-webhook';

/** `whsec_` + 32 random bytes as base64url (43 characters). */
export function newWebhookSecret(): string {
  return `${webhookSecretPrefix}${randomBytes(32).toString('base64url')}`;
}
/** `v1=<hex>`: HMAC-SHA256 over `${timestamp}.${body}`. */
export function sign(secret: string, timestamp: number, body: string): string {
  return `v1=${createHmac('sha256', Buffer.from(secret, 'utf8')).update(`${timestamp}.${body}`, 'utf8').digest('hex')}`;
}
/** What a receiver does (and the tests): constant-time compare, timestamp within the tolerance. */
export function verifySignature(
  secret: string,
  input: {
    timestamp: string | number;
    body: string;
    signature: string;
    now?: number;
    tolerance?: number;
  },
): boolean {
  const timestamp = Number(input.timestamp);
  if (!Number.isInteger(timestamp)) return false;
  const now = Math.floor((input.now ?? Date.now()) / 1000);
  if (Math.abs(now - timestamp) > (input.tolerance ?? signatureTolerance)) return false;
  const expected = Buffer.from(sign(secret, timestamp, input.body), 'utf8');
  const given = Buffer.from(String(input.signature), 'utf8');
  return expected.length === given.length && timingSafeEqual(expected, given);
}
/** The headers of one delivery (a new timestamp and signature for every send, a resend included). */
export function signedHeaders(input: {
  secret: string;
  event: string;
  deliveryId: string;
  body: string;
  now?: number;
  /** The app's own header names (`x-acme` → `x-acme-event`, …). Default `x-webhook`. */
  prefix?: string;
  userAgent?: string;
}): Record<string, string> {
  const timestamp = Math.floor((input.now ?? Date.now()) / 1000);
  const prefix = input.prefix ?? webhookHeaderPrefix;
  return {
    'content-type': 'application/json',
    'user-agent': input.userAgent ?? webhookUserAgent,
    [`${prefix}-event`]: input.event,
    [`${prefix}-delivery`]: input.deliveryId,
    [`${prefix}-timestamp`]: String(timestamp),
    [`${prefix}-signature`]: sign(input.secret, timestamp, input.body),
  };
}
