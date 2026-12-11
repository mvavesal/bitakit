import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { aiCredits } from '../../index.js';

/** ai-credits.meter: what a person used this month against their limits, and how much is left as a share. */
export default defineAction({
  title: 'My AI credits this month',
  description:
    "The signed-in person's own AI credits this month: what they used, their limits and what is left.",
  access: 'organization',
  expose: true,
  type: 'query',
  input: z.strictObject({
    place: z.string().max(191).optional().describe('Only for apps with places: the place to count'),
  }),
  execute: ({ input, ctx, services }) => getService(services, aiCredits).meter(ctx, input),
});
