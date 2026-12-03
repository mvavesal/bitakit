import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';

/** marketplace.item: one item version (the newest by default) with this organization's install state. */
export default defineAction({
  access: 'organization',
  expose: true,
  type: 'query',
  input: z.object({ id: z.string().min(3).max(200), version: z.string().max(100).optional() }),
  async execute({ input, ctx, services, application, signal }) {
    const { listing, ...item } = await services.marketplace.catalog.item(
      input.id,
      input.version,
      signal,
    );
    const install = await services.marketplace.installers.state(item, listing, {
      ctx,
      services,
      application,
    });
    return { ...item, install };
  },
});
