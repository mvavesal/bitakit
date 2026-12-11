import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWebhooks, webhookLimits } from '../../index.js';
import { id } from './-input.js';

/** webhooks.deliveries: what was sent to one webhook, newest first. */
export default defineAction({
  access: { permission: manageWebhooks },
  expose: true,
  input: z.strictObject({
    id,
    page: z.number().int().min(1).max(100_000).default(1),
    pageSize: z.number().int().min(1).max(webhookLimits.pageSize).default(25),
  }),
  execute: ({ input, ctx, services }) =>
    services.webhooks.endpoints.deliveries(ctx, input.id, input),
});
