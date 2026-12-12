import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { assistantHistory } from '../../index.js';

/** assistant.remove: deletes one of the person's chats. */
export default defineAction({
  title: 'Delete a chat with the assistant',
  access: 'organization',
  expose: true,
  input: z.strictObject({ id: z.string().min(1).max(64) }),
  execute: ({ ctx, input, services }) =>
    getService(services, assistantHistory).remove(ctx, input.id),
});
