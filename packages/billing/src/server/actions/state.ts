import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { billingStore, readBilling } from '../../index.js';

/** billing.state: the organization's plan, its subscription and the plans to choose from. */
export default defineAction({
  access: { permission: readBilling },
  expose: true,
  execute: ({ ctx, services }) => getService(services, billingStore).state(ctx),
});
