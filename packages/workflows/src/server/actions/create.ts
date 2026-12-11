import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWorkflows, workflows } from '../../index.js';

/** workflows.create: a new workflow that begins with the chosen trigger, the given steps, or empty. */
export default defineAction({
  access: { permission: manageWorkflows },
  expose: true,
  input: z.strictObject({
    name: z.string().trim().min(1).max(180),
    description: z.string().trim().max(1000).optional(),
    trigger: z.string().min(1).max(120).optional(),
    graph: z.unknown().optional(),
    icon: z.string().max(60).optional(),
    color: z.string().max(40).optional(),
  }),
  execute: ({ input, ctx, services }) => getService(services, workflows).create(ctx, input),
});
