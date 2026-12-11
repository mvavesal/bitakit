import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWorkflows, workflows } from '../../index.js';

/** workflows.runs: a workflow's latest runs, 30 at a time. */
export default defineAction({
  access: { permission: manageWorkflows },
  expose: true,
  type: 'query',
  input: z.strictObject({
    workflowId: z.string().min(1).max(100),
    before: z.iso.datetime().optional(),
  }),
  execute: ({ input, ctx, services }) => getService(services, workflows).runs(ctx, input),
});
