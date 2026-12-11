import { getService } from '@bitakit/core';
import { defineInterceptor } from '@bitakit/core/server';
import { audit } from '../../index.js';

// Server operations of the whole app, after they succeeded: only the event files that wait for
// exactly this operation write a row. Observes; never changes the call.
export default defineInterceptor({
  action: '*',
  scope: 'global',
  after({ id, input, ctx, result, services }) {
    const log = getService(services, audit);
    if (!log.waitsFor(id)) return;
    void log.observed({ operation: id, input, result, ctx });
  },
});
