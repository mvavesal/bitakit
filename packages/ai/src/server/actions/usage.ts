import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { aiModels, aiUsageRanges, readAi } from '../../index.js';

/** ai.usage: what the organization's model calls used in a range: totals, per day, per person and model. */
export default defineAction({
  access: { permission: readAi },
  expose: true,
  input: z.strictObject({ range: z.enum(aiUsageRanges).default('30d') }),
  execute: ({ input, ctx, services }) => getService(services, aiModels).report(ctx, input),
});
