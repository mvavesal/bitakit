import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { assistantHistory } from '../../index.js';

/** assistant.rename: gives one of the person's chats another name. */
export default defineAction({
  title: 'Rename a chat with the assistant',
  access: 'organization',
  expose: true,
  input: z.strictObject({ id: z.string().min(1).max(64), title: z.string().max(200) }),
  execute: ({ ctx, input, services }) =>
    getService(services, assistantHistory).rename(ctx, input.id, input.title),
});
