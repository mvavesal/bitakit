import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { notificationLimits } from '../../index.js';

/** inbox.list: a member's own notes in the organization they have open, newest first. */
export default defineAction({
  title: 'My notifications',
  description: "The signed-in person's notifications in this organization, newest first.",
  access: 'organization',
  expose: true,
  type: 'query',
  input: z.object({
    filter: z.enum(['all', 'unread']).default('all').describe('all, or only the unread ones'),
    page: z.number().int().min(1).max(1000).default(1),
    pageSize: z.number().int().min(1).max(notificationLimits.pageSize).default(20),
  }),
  execute: ({ input, ctx, services }) => services.inbox.notes.list(ctx, input),
});
