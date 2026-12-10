import { getService } from '@bitakit/core';
import { defineInterceptor } from '@bitakit/core/server';
import { webhooks } from '../../index.js';

// Server operations of the whole app, after they succeeded: only the event files that wait for
// exactly this operation send something. Observes; never changes the call.
export default defineInterceptor({
  action: '*',
  scope: 'global',
  after({ id, input, ctx, result, services }) {
    const service = getService(services, webhooks);
    if (!service.waitsFor(id)) return;
    void service.observed({ operation: id }, { operation: id, input, result, ctx });
  },
});
