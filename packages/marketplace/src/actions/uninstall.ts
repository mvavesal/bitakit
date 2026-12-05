import { defineAction } from '@bitakit/core';

/**
 * marketplace.uninstall: removes an item from this organization (the Uninstall entry of the item
 * page's Install menu), after the person confirms. `title` only names the item in the texts.
 */
export default defineAction<{ id: string; title: string }>({
  title: 'Uninstall',
  // Only where the app serves the marketplace's operations (see services/browse.ts).
  visible: ({ services }) => services.marketplace.browse.served,
  confirm: ({ input }) => ({
    title: `Uninstall ${input?.title ?? 'this item'}?`,
    description: 'It is removed from this organization. You can install it again later.',
    destructive: true,
  }),
  execute: ({ services, input }) => services.marketplace.browse.uninstall({ id: input.id }),
  success: ({ result, input }) =>
    (result as { message: string | null }).message ?? `${input.title} is uninstalled.`,
});
