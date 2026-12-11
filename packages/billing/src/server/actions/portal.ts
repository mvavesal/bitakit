import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { billingStore, manageBilling } from '../../index.js';

/** billing.portal: the organization's own billing page at the provider (card, invoices, cancelling). */
export default defineAction({
  access: { permission: manageBilling },
  expose: true,
  execute: ({ ctx, services }) => getService(services, billingStore).portal(ctx),
});
