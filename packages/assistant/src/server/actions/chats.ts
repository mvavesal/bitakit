import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { assistantHistory } from '../../index.js';

/** assistant.chats: the person's own chats in this organization, the newest first. */
export default defineAction({
  title: 'My chats with the assistant',
  access: 'organization',
  expose: true,
  type: 'query',
  execute: ({ ctx, services }) => getService(services, assistantHistory).list(ctx),
});
