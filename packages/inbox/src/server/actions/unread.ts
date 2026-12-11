import { defineAction } from '@bitakit/core/server';

/** inbox.unread: how many notes the signed-in person has not read (the bell's number). */
export default defineAction({
  title: 'Unread notifications',
  description: 'How many notifications the signed-in person has not read yet.',
  access: 'organization',
  expose: true,
  type: 'query',
  execute: async ({ ctx, services }) => ({ unread: await services.inbox.notes.unread(ctx) }),
});
