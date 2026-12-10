import { getService, type RequestContext } from '@bitakit/core';
import { defineInterceptor, isOperationError } from '@bitakit/core/server';
import { usage } from '../../index.js';

// Counts server operations of the whole app by themselves: the calls of an API key as meter
// `api` (subject: the key), and with `count: 'all'` also people's calls as meter `app`. The
// amount is the call's duration in milliseconds. Observes; never changes the call.

const started = new WeakMap<object, number>();
function count(ctx: RequestContext, services: object, outcome: 'ok' | 'refused' | 'failed') {
  const meter = getService(services, usage);
  const ownerId = ctx.organization?.id;
  const user = ctx.user as { id?: string; key?: boolean; system?: boolean } | null | undefined;
  if (meter.counts === 'none' || !ownerId || !user || user.system) return;
  const key = user.key === true;
  if (!key && meter.counts !== 'all') return;
  const begun = started.get(ctx);
  meter.record({
    ownerId,
    meter: key ? 'api' : 'app',
    subject: key ? (user.id ?? '') : '',
    amount: begun === undefined ? 0 : Date.now() - begun,
    outcome,
  });
}

export default defineInterceptor({
  action: '*',
  scope: 'global',
  before({ ctx }) {
    started.set(ctx, Date.now());
  },
  after({ ctx, services }) {
    count(ctx, services, 'ok');
  },
  onError({ ctx, services, error }) {
    count(ctx, services, isOperationError(error) && error.status < 500 ? 'refused' : 'failed');
  },
});
