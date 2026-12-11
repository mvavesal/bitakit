// The operation reminders.list: the organization's reminders, newest first.
import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { database } from '@bitakit/data';

export default defineAction({
  access: 'organization',
  expose: true,
  async execute({ ctx, services }) {
    const rows = await getService(services, database)
      .as(ctx)
      .reminder.findMany({ orderBy: { createdAt: 'desc' }, take: 20 });
    return {
      items: rows.map((row) => ({
        id: row.id,
        text: row.text,
        tries: row.tries,
        sent: row.sentAt !== null,
      })),
    };
  },
});
