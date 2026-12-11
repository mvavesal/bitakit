import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWebhooks } from '../../index.js';
import { id } from './-input.js';

/** webhooks.remove: removes a webhook and the record of what was sent to it. */
export default defineAction({
  access: { permission: manageWebhooks },
  expose: true,
  input: z.strictObject({ id }),
  execute: async ({ input, ctx, services }) => {
    await services.webhooks.endpoints.remove(ctx, input.id);
    return { removed: true };
  },
});
