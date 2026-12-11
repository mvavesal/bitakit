import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWorkflows, workflows } from '../../index.js';

/** workflows.cancel: stops a run that has not finished. */
export default defineAction({
  access: { permission: manageWorkflows },
  expose: true,
  input: z.strictObject({ id: z.string().min(1).max(100) }),
  execute: ({ input, ctx, services }) => getService(services, workflows).cancel(ctx, input.id),
});
