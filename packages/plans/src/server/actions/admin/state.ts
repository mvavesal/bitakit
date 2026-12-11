import { assertAdminCall } from '@bitakit/admin-api/server';
import { defineAction } from '@bitakit/core/server';

/** plans.admin.state: the plans in force, the version to save against and the features plans can set. */
export default defineAction({
  access: 'user',
  execute: ({ ctx, services }) => {
    assertAdminCall(ctx);
    return services.plans.plans.state();
  },
});
