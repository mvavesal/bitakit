import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { billingStore } from '../../index.js';

/**
 * billing.confirm: back from paying, the checkout is read from the provider itself and recorded at
 * once when it belongs to the organization. The browser only names it; nothing it says is taken.
 */
export default defineAction({
  access: 'organization',
  expose: true,
  input: z.strictObject({ session: z.string().min(3).max(300) }),
  execute: ({ input, ctx, services }) => getService(services, billingStore).confirm(ctx, input),
});
