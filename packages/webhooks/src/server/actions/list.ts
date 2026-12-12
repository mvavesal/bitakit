import { defineAction } from '@bitakit/core/server';

/** webhooks.list: the organization's webhooks and the events the app offers. */
export default defineAction({
  access: { permission: { webhooks: ['manage'] } },
  expose: true,
  execute: async ({ ctx, services }) => ({
    webhooks: await services.webhooks.endpoints.list(ctx),
    events: services.webhooks.endpoints.events(),
  }),
});
