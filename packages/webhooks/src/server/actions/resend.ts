import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { id } from './-input.js';

/** webhooks.resend: sends a delivery's body again as a new delivery. */
export default defineAction({
  access: { permission: { webhooks: ['manage'] } },
  expose: true,
  input: z.strictObject({ deliveryId: id }),
  execute: ({ input, ctx, services }) => services.webhooks.endpoints.resend(ctx, input.deliveryId),
});
