import { defineAction } from '@bitakit/core/server';

/** inbox.topics: what people can be told about, for the settings page. */
export default defineAction({
  access: 'user',
  expose: true,
  execute: ({ services }) => ({ topics: services.inbox.notes.topics() }),
});
