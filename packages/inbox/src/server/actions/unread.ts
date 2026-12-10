import { defineAction } from '@bitakit/core/server';

/** inbox.unread: how many notes the signed-in person has not read (the bell's number). */
export default defineAction({
  access: 'organization',
  expose: true,
  execute: async ({ ctx, services }) => ({ unread: await services.inbox.notes.unread(ctx) }),
});
