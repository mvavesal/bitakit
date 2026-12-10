import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { readUsage, usageLimits } from '../../index.js';

/** usage.days: the organization's usage day by day per meter, for a chart. */
export default defineAction({
  access: { permission: readUsage },
  expose: true,
  input: z.strictObject({
    meter: z.string().min(1).max(120).optional(),
    days: z.number().int().min(1).max(usageLimits.days).default(30),
    zone: z.string().min(1).max(60).optional(),
  }),
  execute: ({ input, ctx, services }) => services.usage.meter.days(ctx, input),
});
