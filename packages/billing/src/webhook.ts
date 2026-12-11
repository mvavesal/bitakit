import { isOperationError, type Server } from '@bitakit/core/server';
import { billingCaller } from './index.js';

// The route the payment provider sends its notifications to. Nothing is read before the provider
// proved the signature (inside the private operation `billing.webhook`); a failure answers an
// error status, so the provider sends the notification again later.

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
const tooLarge = () =>
  json(413, { error: { code: 'BAD_REQUEST', message: 'The notification is too large.' } });

export type BillingWebhookOptions = {
  /** The largest body in bytes. Default 512 KB. */
  maxBytes?: number;
};
/**
 * The app's route for the payment provider's notifications:
 *
 *     // src/app/api/billing/webhook/route.ts
 *     import { billingWebhook } from '@bitakit/billing/webhook';
 *     import { server } from '@/bitakit.gen.server';
 *     export const { POST } = billingWebhook(server);
 *
 * At the provider, the endpoint is `<app address>/api/billing/webhook`.
 */
export function billingWebhook(server: Server, options: BillingWebhookOptions = {}) {
  const limit = options.maxBytes ?? 512 * 1024;
  const POST = async (request: Request): Promise<Response> => {
    if (Number(request.headers.get('content-length') ?? 0) > limit) return tooLarge();
    const body = await request.text();
    if (body.length > limit) return tooLarge();
    const headers: Record<string, string> = {};
    let count = 0;
    for (const [name, value] of request.headers)
      if (value.length <= 8000 && count++ < 100) headers[name] = value;
    const caller = server.system(billingCaller) as unknown as {
      billing?: { webhook?: (input: unknown) => Promise<{ handled: boolean }> };
    };
    const receive = caller.billing?.webhook;
    if (typeof receive !== 'function')
      return json(404, { error: { code: 'NOT_FOUND', message: 'Billing is not installed.' } });
    try {
      const { handled } = await receive({ body, headers });
      return json(200, { received: true, handled });
    } catch (error) {
      if (!isOperationError(error)) throw error;
      return json(error.status, { error: error.toJSON() });
    }
  };
  return { POST };
}
