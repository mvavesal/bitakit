import { createHmac, timingSafeEqual } from 'node:crypto';

// How an admin app (the operator's own dashboard, another server) proves a call to the product
// app: an HMAC-SHA256 with a secret both servers hold, over `<unix seconds>.<call>.<raw body>`.
// The call's name is signed, so a signed read can never be replayed as a write; the timestamp
// limits a replay to five minutes. No person, session or API key is part of it.

export const adminHeaders = {
  timestamp: 'x-admin-timestamp',
  signature: 'x-admin-signature',
} as const;
export const adminClockSkewSeconds = 300;
/** The server env both apps read the secret from. */
export const adminSecretEnv = 'BITAKIT_ADMIN_SECRET';
/** At least 32 characters, so a guessable secret never opens the admin calls. */
export const adminSecretOk = (secret: string | undefined): secret is string =>
  typeof secret === 'string' && secret.trim().length >= 32;

export function signAdminCall(secret: string, name: string, body: string, now = Date.now()) {
  const timestamp = String(Math.floor(now / 1000));
  return {
    timestamp,
    signature: createHmac('sha256', secret).update(`${timestamp}.${name}.${body}`).digest('hex'),
  };
}

export function verifyAdminCall(
  secret: string | undefined,
  name: string,
  request: { headers: Headers; body: string },
  now = Date.now(),
): boolean {
  if (!adminSecretOk(secret)) return false;
  const timestamp = request.headers.get(adminHeaders.timestamp) ?? '';
  const signature = request.headers.get(adminHeaders.signature) ?? '';
  if (!/^\d{1,12}$/.test(timestamp) || !/^[0-9a-f]{64}$/.test(signature)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > adminClockSkewSeconds) return false;
  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.${name}.${request.body}`)
    .digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

/** A call the product app refused or could not answer. */
export class AdminCallError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AdminCallError';
  }
}
/**
 * The admin app's side: `const admin = adminClient({ url: 'https://app.example.com/api/admin' })`,
 * then `await admin.call('better-auth.organizations', { q: 'acme' })`. Server only: it holds the
 * secret (`BITAKIT_ADMIN_SECRET` unless given).
 */
export function adminClient(options: { url: string; secret?: string; fetch?: typeof fetch }) {
  const base = options.url.replace(/\/+$/, '');
  return {
    async call<Result = unknown>(name: string, input: unknown = {}): Promise<Result> {
      const secret = options.secret ?? process.env[adminSecretEnv];
      if (!adminSecretOk(secret))
        throw new AdminCallError(0, 'NO_SECRET', `${adminSecretEnv} is missing or too short.`);
      const body = JSON.stringify(input);
      const proof = signAdminCall(secret, name, body);
      const response = await (options.fetch ?? fetch)(`${base}/${name}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [adminHeaders.timestamp]: proof.timestamp,
          [adminHeaders.signature]: proof.signature,
        },
        body,
        cache: 'no-store',
      });
      const answer = (await response.json().catch(() => null)) as {
        data?: Result;
        error?: { code?: string; message?: string };
      } | null;
      if (!response.ok || !answer || answer.error)
        throw new AdminCallError(
          response.status,
          answer?.error?.code ?? 'FAILED',
          answer?.error?.message ?? 'The app did not answer.',
        );
      return answer.data as Result;
    },
  };
}
