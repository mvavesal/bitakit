import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { billingStore, manageBilling } from '../../index.js';

/**
 * billing.checkout: the payment provider's page to subscribe to a plan. Paying there changes
 * nothing yet: the plan follows once the provider's signed notification arrives.
 */
export default defineAction({
  access: { permission: manageBilling },
  expose: true,
  input: z.strictObject({
    plan: z.string().min(1).max(60),
    interval: z.enum(['month', 'year']),
  }),
  execute: ({ input, ctx, services }) => getService(services, billingStore).checkout(ctx, input),
});
