import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { aiCredits, limitScopes, manageAiCredits } from '../../index.js';

/**
 * ai-credits.limit: sets or removes one monthly limit. `credits`: whole credits per month; null
 * removes the default or a place's limit and, for a person, means "no limit"; 'default' makes a
 * person follow the default again.
 */
export default defineAction({
  access: { permission: manageAiCredits },
  expose: true,
  input: z.strictObject({
    scope: z.enum(limitScopes),
    target: z.string().min(1).max(191).optional(),
    credits: z.union([z.number().int().min(0).max(2_000_000_000), z.null(), z.literal('default')]),
  }),
  execute: ({ input, ctx, services }) => getService(services, aiCredits).setLimit(ctx, input),
});
