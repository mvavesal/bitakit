import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { aiCredits } from '../../index.js';

/** ai-credits.meter: what a person used this month against their limits, and how much is left as a share. */
export default defineAction({
  access: 'organization',
  expose: true,
  input: z.strictObject({ place: z.string().max(191).optional() }),
  execute: ({ input, ctx, services }) => getService(services, aiCredits).meter(ctx, input),
});
