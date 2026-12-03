import { defineAction } from '@bitakit/core';

/** marketplace.install: installs one product version in this organization (the product page's button). */
export default defineAction<{ id: string; version: string }>({
  title: 'Install',
  // Only where the app serves the marketplace's operations (see services/browse.ts).
  visible: ({ services }) => services.marketplace.browse.served,
  execute: ({ services, input }) => services.marketplace.browse.install(input),
  success: ({ result }) => (result as { message: string }).message,
});
