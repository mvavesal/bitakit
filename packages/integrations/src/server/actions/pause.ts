import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { integrations, manageIntegrations } from '../../index.js';

/** integrations.pause: incoming events are answered and dropped, actions refuse, until it is resumed. */
export default defineAction({
  access: { permission: manageIntegrations },
  expose: true,
  input: z.strictObject({
    integration: z.string().min(1).max(63),
    expectedVersion: z.number().int().min(1),
  }),
  execute: ({ input, ctx, services }) => getService(services, integrations).pause(ctx, input),
});
