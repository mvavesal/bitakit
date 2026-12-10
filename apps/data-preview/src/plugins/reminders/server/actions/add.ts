// The operation reminders.add: the reminder and the job that sends it are written in one
// transaction, so there is never a reminder nobody sends or a job without its reminder.
import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import { jobs } from '@bitakit/jobs';
import { z } from 'zod';

export default defineAction({
  access: 'organization',
  expose: true,
  input: z.object({ text: z.string().trim().min(1).max(200) }),
  async execute({ input, ctx, services }) {
    const queue = getService(services, jobs);
    const id = await getService(services, database)
      .as(ctx)
      .$transaction(async (tx) => {
        const reminder = await tx.reminder.create({ data: { text: input.text } });
        await queue.add(tx, 'reminders.send', { reminderId: reminder.id });
        return reminder.id;
      });
    // Committed: have the worker look now instead of at its next round.
    void queue.kick();
    return { id };
  },
});
