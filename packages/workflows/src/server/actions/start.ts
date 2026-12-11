import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWorkflows, workflows } from '../../index.js';

/** workflows.start: "Run now" for a published workflow that starts by hand. */
export default defineAction({
  access: { permission: manageWorkflows },
  expose: true,
  input: z.strictObject({
    id: z.string().min(1).max(100),
    data: z.record(z.string(), z.json()).optional(),
  }),
  execute: ({ input, ctx, services }) => getService(services, workflows).start(ctx, input),
});
