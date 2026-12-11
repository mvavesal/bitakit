import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWorkflows, workflows } from '../../index.js';

/** workflows.switch: turns the published version on or off. */
export default defineAction({
  access: { permission: manageWorkflows },
  expose: true,
  input: z.strictObject({
    id: z.string().min(1).max(100),
    enabled: z.boolean(),
    expectedVersion: z.number().int().min(1),
  }),
  execute: ({ input, ctx, services }) => getService(services, workflows).setEnabled(ctx, input),
});
