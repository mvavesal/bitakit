import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';

const ids = z.array(z.string().min(1).max(200)).max(50).optional();

/**
 * marketplace.items: the marketplace's items for this app's product and for every BitaKit app,
 * with their facets and this organization's install state. The product is the app's own bundle id,
 * never the caller's input.
 */
export default defineAction({
  access: 'organization',
  expose: true,
  type: 'query',
  input: z
    .object({
      scope: z.enum(['all', 'product', 'general']).optional(),
      kind: ids,
      category: ids,
      contains: ids,
      q: z.string().max(200).optional(),
    })
    .default({}),
  async execute({ input, ctx, services, application, signal }) {
    const view = await services.marketplace.catalog.items(
      { ...input, product: application.bundle },
      signal,
    );
    const items = await services.marketplace.installers.states(view.items, {
      ctx,
      services,
      application,
    });
    return { ...view, items };
  },
});
