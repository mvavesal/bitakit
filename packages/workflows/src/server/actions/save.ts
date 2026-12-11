import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { manageWorkflows, workflows } from '../../index.js';

/** workflows.save: the draft's name, description or steps; the published version stays as it is. */
export default defineAction({
  access: { permission: manageWorkflows },
  expose: true,
  input: z.strictObject({
    id: z.string().min(1).max(100),
    expectedVersion: z.number().int().min(1),
    name: z.string().trim().min(1).max(180).optional(),
    description: z.string().trim().max(1000).optional(),
    icon: z.string().max(60).optional(),
    color: z.string().max(40).optional(),
    graph: z.unknown().optional(),
  }),
  execute: ({ input, ctx, services }) => getService(services, workflows).save(ctx, input),
});
