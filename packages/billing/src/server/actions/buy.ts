import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { billingStore, manageBilling } from '../../index.js';

/**
 * billing.buy: the provider's page to pay once for an item (`server/contributions/billing-items/`).
 * `path` is the app's own page to come back to, such as `/settings/organization/ai-credits`.
 */
export default defineAction({
  access: { permission: manageBilling },
  expose: true,
  input: z.strictObject({
    item: z.string().min(3).max(120),
    quantity: z.number().int().min(1).max(1000).optional(),
    path: z
      .string()
      .max(300)
      .regex(/^\/(?!\/)[A-Za-z0-9/_\-.?=&]*$/, 'A path of this app, such as /settings.')
      .optional(),
  }),
  execute: ({ input, ctx, services }) => getService(services, billingStore).buy(ctx, input),
});
