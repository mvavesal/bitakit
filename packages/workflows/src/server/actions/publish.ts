import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWorkflows, workflows } from '../../index.js';

/** workflows.publish: the draft becomes the version that runs; the workflow is on. */
export default defineAction({
  access: { permission: manageWorkflows },
  expose: true,
  input: z.strictObject({
    id: z.string().min(1).max(100),
    expectedVersion: z.number().int().min(1),
  }),
  execute: ({ input, ctx, services }) => getService(services, workflows).publish(ctx, input),
});
