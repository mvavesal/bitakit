import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { aiCredits } from '../../index.js';

/** ai-credits.confirm: back from paying, the payment is read from the provider and the credits added at once. */
export default defineAction({
  access: 'organization',
  expose: true,
  input: z.strictObject({ session: z.string().min(3).max(300) }),
  execute: ({ input, ctx, services }) => getService(services, aiCredits).confirm(ctx, input),
});
