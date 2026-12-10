import { assertAdminCall } from '@bitakit/admin-api/server';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';

/** plans.admin.save: stores a whole plan set; it is in force for every organization from then on. */
export default defineAction({
  access: 'user',
  input: z.strictObject({
    set: z.unknown(),
    version: z.number().int().min(0),
    by: z.string().trim().max(200).default(''),
  }),
  execute: ({ input, ctx, services }) => {
    assertAdminCall(ctx);
    return services.plans.plans.save(input);
  },
});
