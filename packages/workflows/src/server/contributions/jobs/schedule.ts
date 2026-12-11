import { getService } from '@bitakit/core';
import { defineJob, GiveUp } from '@bitakit/jobs';
import { z } from 'zod';
import { workflows } from '../../../index.js';

/** workflows.schedule: one slot of a schedule. Starts its run once and sets up the next slot. */
export default defineJob({
  input: z.object({
    workflowId: z.string().min(1),
    revision: z.number().int().min(1),
    block: z.string().min(1),
    slot: z.string().min(1),
  }),
  execute: async ({ input, job, services }) => {
    if (!job.owner) throw new GiveUp('A schedule belongs to an organization.');
    await getService(services, workflows).scheduled(job.owner, input);
  },
});
