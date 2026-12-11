import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { integrationLimits, integrations, manageIntegrations } from '../../index.js';

/** integrations.connect: connects a service or changes its fields; an empty secret field keeps its value. */
export default defineAction({
  access: { permission: manageIntegrations },
  expose: true,
  input: z.strictObject({
    integration: z.string().min(1).max(63),
    settings: z.record(z.string().max(100), z.string().max(integrationLimits.fieldLength)),
    expectedVersion: z.number().int().min(1).optional(),
  }),
  execute: ({ input, ctx, services }) => getService(services, integrations).connect(ctx, input),
});
