import { getService } from '@bitakit/core';
import { defineJob, GiveUp } from '@bitakit/jobs';
import { z } from 'zod';
import { webhookLimits, webhooks } from '../../../index.js';

/** webhooks.deliver: one delivery to one webhook, tried again with growing waits for about a day. */
export default defineJob({
  input: z.object({ deliveryId: z.string().min(1) }),
  retry: webhookLimits.retry,
  execute: async ({ input, job, services, signal }) => {
    if (!job.owner) throw new GiveUp('A delivery belongs to an organization.');
    const last = job.attempt >= webhookLimits.retry.attempts;
    await getService(services, webhooks).attempt(job.owner, input.deliveryId, last, signal);
  },
});
