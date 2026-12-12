import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { integrations } from '../../index.js';

/** integrations.overview: the integrations the app offers and the organization's connections; never a secret. */
export default defineAction({
  title: "The organization's integrations",
  description:
    'The services the app can connect to, which of them the organization connected, their fields (never the secret values), events and actions.',
  access: { permission: { integrations: ['manage'] } },
  expose: true,
  type: 'query',
  execute: ({ ctx, services }) => getService(services, integrations).overview(ctx),
});
