// The job reminders.send. A job has no request: it reads with the trusted database and names
// the owner itself (`job.owner`, the organization the job was added for).
import { getService } from '@bitakit/core';
import { database } from '@bitakit/data';
import { defineJob, GiveUp } from '@bitakit/jobs';
import { z } from 'zod';

export default defineJob({
  input: z.object({ reminderId: z.string() }),
  retry: { delayMs: 2_000 },
  async execute({ input, job, services }) {
    const reminders = getService(services, database).trusted.reminder;
    const reminder = await reminders.findFirst({
      where: { id: input.reminderId, ownerId: job.owner },
    });
    if (!reminder) throw new GiveUp('The reminder was removed.');
    await reminders.update({ where: { id: reminder.id }, data: { tries: job.attempt } });
    // Stands in for a mail server that does not answer the first time.
    if (job.attempt === 1 && reminder.text.toLowerCase().includes('retry'))
      throw new Error('The mail server did not answer.');
    await reminders.update({ where: { id: reminder.id }, data: { sentAt: new Date() } });
  },
});
