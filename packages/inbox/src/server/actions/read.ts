import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';

/** inbox.read: the signed-in person marks their own notes read: the named ones, or all. */
export default defineAction({
  access: 'organization',
  expose: true,
  input: z.union([
    z.strictObject({ all: z.literal(true) }),
    z.strictObject({ ids: z.array(z.uuid()).min(1).max(100) }),
  ]),
  execute: async ({ input, ctx, services }) => ({
    changed: await services.inbox.notes.markRead(ctx, 'all' in input ? 'all' : input.ids),
  }),
});
