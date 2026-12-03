import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';

const ids = z.array(z.string().min(1).max(200)).max(50).optional();

/**
 * marketplace.products: the marketplace's products for this app and for every BitaKit app,
 * with their facets and this organization's install state. The app id is this app's own bundle
 * id, never the caller's input.
 */
export default defineAction({
  access: 'organization',
  expose: true,
  type: 'query',
  input: z
    .object({
      scope: z.enum(['all', 'app', 'general']).optional(),
      kind: ids,
      category: ids,
      contains: ids,
      q: z.string().max(200).optional(),
    })
    .default({}),
  async execute({ input, ctx, services, application, signal }) {
    const view = await services.marketplace.catalog.products(
      { ...input, app: application.bundle },
      signal,
    );
    const products = await services.marketplace.installers.states(view.products, {
      ctx,
      services,
      application,
    });
    return { ...view, products };
  },
});
