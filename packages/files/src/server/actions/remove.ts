import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';

/** files.remove: removes a file of the organization (its bytes go). */
export default defineAction({
  access: { permission: { files: ['manage'] } },
  expose: true,
  input: z.strictObject({ id: z.string().min(1).max(64) }),
  execute: async ({ input, ctx, services }) => {
    await services.files.store.remove(ctx, input.id);
    return { removed: true };
  },
});
