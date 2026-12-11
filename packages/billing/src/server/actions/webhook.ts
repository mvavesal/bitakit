import { getService } from '@bitakit/core';
import { defineAction, OperationError } from '@bitakit/core/server';
import { z } from 'zod';
import { billingCaller, billingStore } from '../../index.js';

/**
 * billing.webhook: one notification of the payment provider. Private: only `billingWebhook`
 * runs it, as the system caller `billing.webhook`; for anyone else it does not exist.
 */
export default defineAction({
  access: 'user',
  input: z.strictObject({
    body: z.string().max(512 * 1024),
    headers: z.record(z.string().max(200), z.string().max(8000)),
  }),
  execute: ({ input, ctx, services }) => {
    const user = ctx.user as { id?: string; system?: boolean } | null;
    if (user?.system !== true || user.id !== `system:${billingCaller}`)
      throw new OperationError('NOT_FOUND', 'Operation not found.');
    return getService(services, billingStore).receive(input);
  },
});
