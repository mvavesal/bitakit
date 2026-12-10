import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';

/** files.read: one file of the member's organization with its bytes. Not exposed (see files.put). */
export default defineAction({
  access: 'organization',
  input: z.object({ id: z.string().min(1).max(64) }),
  execute: ({ input, ctx, services }) => services.files.store.read(ctx, input.id),
});
