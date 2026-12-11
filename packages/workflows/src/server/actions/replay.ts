import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWorkflows, workflows } from '../../index.js';

/** workflows.replay: runs a finished run again as a test, with its steps and its data. */
export default defineAction({
  access: { permission: manageWorkflows },
  expose: true,
  input: z.strictObject({ runId: z.string().min(1).max(100) }),
  execute: ({ input, ctx, services }) => getService(services, workflows).replay(ctx, input),
});
