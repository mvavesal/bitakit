import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { installFilters } from '../../filters.js';
import { installedView } from '../../installed.js';
import { installWayIds } from '@bitakit/marketplace-format';

const ids = z.array(z.string().min(1).max(200)).max(50).optional();

/**
 * marketplace.items: the marketplace's items for this app's product and for every BitaKit app,
 * with their facets and this organization's install state, also counted (`facets.install`).
 * `status` narrows it to what the organization has installed (`installed`) or can update
 * (`update`). Packages are matched in the browser, which knows the app's packages
 * (`withPackageState`). The product is the app's own bundle id and whether packages show is its
 * config `catalog.packages`, never the caller's input.
 */
export default defineAction({
  access: 'organization',
  expose: true,
  type: 'query',
  input: z
    .object({
      scope: z.enum(['all', 'product', 'general']).optional(),
      installWay: z.array(z.enum(installWayIds)).max(installWayIds.length).optional(),
      artifact: ids,
      kind: ids,
      category: ids,
      contains: ids,
      q: z.string().max(200).optional(),
      publisher: z.string().min(1).max(100).optional(),
      status: z.enum(installFilters).optional(),
    })
    .default({}),
  async execute({ input, ctx, services, application, config, signal }) {
    const packages = config.plugin.get<boolean>('catalog.packages', true) !== false;
    const { status, ...query } = input;
    const view = await services.marketplace.catalog.items(
      { ...query, product: application.bundle, packages },
      signal,
    );
    const items = await services.marketplace.installers.states(view.items, {
      ctx,
      services,
      application,
    });
    return installedView({ ...view, items }, status);
  },
});
