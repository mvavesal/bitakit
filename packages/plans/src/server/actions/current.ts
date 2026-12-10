import { defineAction } from '@bitakit/core/server';

/** plans.current: the plan of the member's organization, with the features it sets. */
export default defineAction({
  access: 'organization',
  expose: true,
  execute: ({ ctx, services }) => services.plans.plans.view(ctx),
});
