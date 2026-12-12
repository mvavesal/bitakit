import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { id } from './-input.js';

/** webhooks.renew-secret: a new signing secret, answered this one time; the old one stops working. */
export default defineAction({
  access: { permission: { webhooks: ['manage'] } },
  expose: true,
  input: z.strictObject({ id }),
  execute: ({ input, ctx, services }) => services.webhooks.endpoints.renewSecret(ctx, input.id),
});
