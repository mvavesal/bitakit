import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { assistantHistory } from '../../index.js';

/** assistant.chat: one of the person's chats with its messages. */
export default defineAction({
  title: 'Open a chat with the assistant',
  access: 'organization',
  expose: true,
  type: 'query',
  input: z.strictObject({ id: z.string().min(1).max(64) }),
  execute: ({ ctx, input, services }) => getService(services, assistantHistory).get(ctx, input.id),
});
