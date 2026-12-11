import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { billingStore, manageBilling } from '../../index.js';

/**
 * billing.change: the payment provider's page to switch the running subscription to another plan
 * or period. The person confirms the price difference there; the plan follows the provider.
 */
export default defineAction({
  access: { permission: manageBilling },
  expose: true,
  input: z.strictObject({
    plan: z.string().min(1).max(60),
    interval: z.enum(['month', 'year']),
  }),
  execute: ({ input, ctx, services }) => getService(services, billingStore).change(ctx, input),
});
