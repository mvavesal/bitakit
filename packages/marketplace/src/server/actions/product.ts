import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';

/** marketplace.product: one product version (the newest by default) with this organization's install state. */
export default defineAction({
  access: 'organization',
  expose: true,
  type: 'query',
  input: z.object({ id: z.string().min(3).max(200), version: z.string().max(100).optional() }),
  async execute({ input, ctx, services, application, signal }) {
    const { listing, ...product } = await services.marketplace.catalog.product(
      input.id,
      input.version,
      signal,
    );
    const install = await services.marketplace.installers.state(product, listing, {
      ctx,
      services,
      application,
    });
    return { ...product, install };
  },
});
