import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWorkflows, workflows } from '../../index.js';

/** workflows.try: runs the draft as a test with the data a trigger would give; nothing leaves the app. */
export default defineAction({
  access: { permission: manageWorkflows },
  expose: true,
  input: z.strictObject({
    id: z.string().min(1).max(100),
    data: z.record(z.string(), z.json()).optional(),
    trigger: z.string().min(1).max(120).optional(),
  }),
  execute: ({ input, ctx, services }) => getService(services, workflows).try(ctx, input),
});
