import { getService } from '@bitakit/core';
import { defineInterceptor } from '@bitakit/core/server';
import { inbox } from '../../index.js';

// Server operations of the whole app, after they succeeded: only topics that wait for exactly
// this operation react, so nothing is built for the others. Observes; never changes the call.
export default defineInterceptor({
  action: '*',
  scope: 'global',
  after({ id, input, ctx, result, services }) {
    const notes = getService(services, inbox);
    if (!notes.waitsFor({ operation: id })) return;
    void notes.dispatch({ operation: id }, { operation: id, input, result, ctx });
  },
});
