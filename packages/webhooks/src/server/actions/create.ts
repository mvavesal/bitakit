import { defineAction } from '@bitakit/core/server';
import { webhookInput } from './-input.js';

/** webhooks.create: adds a webhook; answers its signing secret this one time. */
export default defineAction({
  access: { permission: { webhooks: ['manage'] } },
  expose: true,
  input: webhookInput,
  execute: ({ input, ctx, services }) => services.webhooks.endpoints.create(ctx, input),
});
