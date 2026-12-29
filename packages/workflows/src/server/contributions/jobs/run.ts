import { getService } from '@bitakit/core';
import { defineJob, GiveUp } from '@bitakit/jobs';
import { z } from 'zod';
import { workflows } from '../../../index.js';

const attempts = 5;
/**
 * workflows.run: one run of a workflow. A try that fails for the app's own reasons (the database
 * is away, the server stops) is tried again and goes on after the last finished step; the last try
 * ends the run as failed.
 */
export default defineJob({
  input: z.object({ runId: z.string().min(1) }),
  // Each of its steps has a time limit, the run itself has none.
  long: true,
  retry: { attempts },
  execute: async ({ input, job, services, signal }) => {
    if (!job.owner) throw new GiveUp('A run belongs to an organization.');
    await getService(services, workflows).execute(
      job.owner,
      input.runId,
      signal,
      job.attempt >= attempts,
    );
  },
});
