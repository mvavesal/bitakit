import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { aiModels, aiUsageRanges } from '../../index.js';

/** ai.usage: what the organization's model calls used in a range: totals, per day, per person and model. */
export default defineAction({
  title: 'AI usage',
  description:
    "What the organization's AI model calls used in a range: calls and tokens in total, per day, per person and per model.",
  access: { permission: { ai: ['read'] } },
  expose: true,
  type: 'query',
  input: z.strictObject({
    range: z
      .enum(aiUsageRanges)
      .default('30d')
      .describe('today, the last 7/30/90 days, this month, last month or the last 12 months'),
  }),
  execute: ({ input, ctx, services }) => getService(services, aiModels).report(ctx, input),
});
