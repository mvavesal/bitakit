import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { id } from './-input.js';

/** webhooks.test: sends the test event now and answers how it went. */
export default defineAction({
  access: { permission: { webhooks: ['manage'] } },
  expose: true,
  input: z.strictObject({ id }),
  execute: async ({ input, ctx, services }) => ({
    delivery: await services.webhooks.endpoints.test(ctx, input.id),
  }),
});
