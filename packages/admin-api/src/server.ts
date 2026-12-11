import type { RequestContext } from '@bitakit/core';
import { isOperationError, OperationError, type Server } from '@bitakit/core/server';
import { adminSecretEnv, verifyAdminCall } from './index.js';

// The product app's side. An admin call is an ordinary private operation in a plugin's
// `server/actions/admin/` folder (id `<plugin>.admin.<name>`): never exposed, and it starts with
// `assertAdminCall(ctx)`. The route below runs it as the system caller `admin` once the call's
// signature is proven. Nothing else in the app can produce that identity.

/** The name of the system caller admin operations run as. */
export const adminCaller = 'admin';
/** Whether a request is a proven admin call. */
export const isAdminCall = (ctx: Pick<RequestContext, 'user'>): boolean => {
  const user = ctx.user as { id?: string; system?: boolean } | null | undefined;
  return user?.system === true && user.id === `system:${adminCaller}`;
};
/** First line of every admin operation: anyone but the proven admin caller gets "not found". */
export function assertAdminCall(ctx: Pick<RequestContext, 'user'>): void {
  if (!isAdminCall(ctx)) throw new OperationError('NOT_FOUND', 'Operation not found.');
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
/** Without the secret, with a wrong one, an old call or an unknown name: all alike. */
const refused = () => json(404, { error: { code: 'NOT_FOUND', message: 'Not found.' } });
const camel = (name: string) =>
  name.replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());

export type AdminHandlerOptions = {
  /** The shared secret; default: the env `BITAKIT_ADMIN_SECRET`. At least 32 characters. */
  secret?: string;
  /** The largest body in bytes. Default 256 KB. */
  maxBytes?: number;
};
/**
 * The admin route of the product app:
 *
 *     // src/app/api/admin/[name]/route.ts
 *     export const { POST } = adminHandler(server);
 *
 * `POST <route>/<plugin>.<name>` with a JSON body and the two signature headers runs the private
 * operation `<plugin>.admin.<name>` and answers `{ data }`.
 */
export function adminHandler(server: Server, options: AdminHandlerOptions = {}) {
  const limit = options.maxBytes ?? 256 * 1024;
  const POST = async (request: Request): Promise<Response> => {
    const name = new URL(request.url).pathname.split('/').filter(Boolean).pop() ?? '';
    const body = await request.text();
    if (body.length > limit) return refused();
    const secret = options.secret ?? process.env[adminSecretEnv];
    if (!verifyAdminCall(secret, name, { headers: request.headers, body })) return refused();
    const match = /^([a-z][a-z0-9-]*)\.([a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*)$/.exec(name);
    if (!match) return refused();
    const id = `${match[1]}.admin.${match[2]}`;
    // Only a private operation of an `admin/` folder: an exposed one could be called by a person.
    const known = (await server.operations()).find((operation) => operation.id === id);
    if (!known) return refused();
    if (known.exposed) {
      console.error(`[bitakit] The admin operation "${id}" is exposed; it was not run.`);
      return refused();
    }
    let input: unknown;
    try {
      input = body ? JSON.parse(body) : {};
    } catch {
      return json(400, { error: { code: 'BAD_REQUEST', message: 'The body is not JSON.' } });
    }
    let run: unknown = server.system(adminCaller);
    for (const part of id.split('.')) {
      const holder = run as Record<string, unknown> | undefined;
      run = holder?.[part] ?? holder?.[camel(part)];
    }
    if (typeof run !== 'function') return refused();
    // An operation without input takes none: the client's empty object is left out.
    const bare =
      known.input === undefined &&
      !!input &&
      typeof input === 'object' &&
      Object.keys(input).length === 0;
    try {
      const call = run as (input?: unknown) => Promise<unknown>;
      return json(200, { data: await (bare ? call() : call(input)) });
    } catch (error) {
      if (!isOperationError(error)) throw error;
      return json(error.status, { error: error.toJSON() });
    }
  };
  return { POST };
}
