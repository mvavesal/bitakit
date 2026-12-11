import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWebhooks } from '../../index.js';
import { id, webhookInput } from './-input.js';

/** webhooks.update: changes a webhook's name, address, events or state. */
export default defineAction({
  access: { permission: manageWebhooks },
  expose: true,
  input: z.strictObject({ id, webhook: webhookInput }),
  execute: async ({ input, ctx, services }) => ({
    webhook: await services.webhooks.endpoints.update(ctx, input.id, input.webhook),
  }),
});
