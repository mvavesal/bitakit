import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWorkflows, workflows } from '../../index.js';

/** workflows.uses: the workflows that run a reusable flow. */
export default defineAction({
  access: { permission: manageWorkflows },
  expose: true,
  type: 'query',
  input: z.strictObject({ id: z.string().min(1).max(100) }),
  execute: ({ input, ctx, services }) => getService(services, workflows).uses(ctx, input),
});
