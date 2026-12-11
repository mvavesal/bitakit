import { getService } from '@bitakit/core';
import { defineJob, GiveUp } from '@bitakit/jobs';
import { z } from 'zod';
import { integrations } from '../../../index.js';

/** integrations.publish: tells the app about one recorded event (`integrations.received`). */
export default defineJob({
  input: z.object({ eventId: z.string().min(1) }),
  execute: async ({ input, job, services }) => {
    if (!job.owner) throw new GiveUp('An event belongs to an organization.');
    await getService(services, integrations).publish(job.owner, input.eventId);
  },
});
