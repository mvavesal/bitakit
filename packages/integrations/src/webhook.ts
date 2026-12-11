import { isOperationError, type Server } from '@bitakit/core/server';
import { integrationLimits, integrationsCaller } from './index.js';

// The route connected services send their requests to: `/api/integrations/<key>`, one key per
// connection. Nothing is read before the integration proved the signature (inside the private
// operation `integrations.receive`); a failure answers an error status, so the service tries again.

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
const tooLarge = () =>
  json(413, { error: { code: 'PAYLOAD_TOO_LARGE', message: 'The request is too large.' } });

/**
 * The app's route for the connected services' requests:
 *
 *     // src/app/api/integrations/[hook]/route.ts
 *     import { integrationsWebhook } from '@bitakit/integrations/webhook';
 *     import { server } from '@/bitakit.gen.server';
 *     export const { POST } = integrationsWebhook(server);
 *
 * The address of each connection shows in Settings › Integrations.
 */
export function integrationsWebhook(server: Server) {
  const limit = integrationLimits.maxBytes;
  const POST = async (request: Request): Promise<Response> => {
    if (Number(request.headers.get('content-length') ?? 0) > limit) return tooLarge();
    const body = await request.text();
    if (body.length > limit) return tooLarge();
    // The last part of the address is the connection's key, whatever folder the route sits in.
    const hook = decodeURIComponent(
      new URL(request.url).pathname.split('/').filter(Boolean).pop() ?? '',
    );
    const headers: Record<string, string> = {};
    let count = 0;
    for (const [name, value] of request.headers)
      if (value.length <= 8000 && count++ < 100) headers[name] = value;
    const caller = server.system(integrationsCaller) as unknown as {
      integrations?: {
        receive?: (input: unknown) => Promise<{ handled: boolean; reason?: string }>;
      };
    };
    const receive = caller.integrations?.receive;
    if (typeof receive !== 'function')
      return json(404, {
        error: { code: 'NOT_FOUND', message: 'Integrations are not installed.' },
      });
    try {
      return json(200, { received: true, ...(await receive({ hook, body, headers })) });
    } catch (error) {
      if (!isOperationError(error)) throw error;
      return json(error.status, { error: error.toJSON() });
    }
  };
  return { POST };
}
