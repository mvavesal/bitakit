import { defineService, OperationError } from '@bitakit/core/server';
import {
  CatalogRequestError,
  createCatalogClient,
  defaultMarketplaceUrl,
  type ItemQuery,
} from '../../api.js';
import type { Listing } from '@bitakit/marketplace-format';

/**
 * The marketplace's API (`/v1`) for this app, read on the server: the browser never talks to the
 * marketplace. Answers become operation errors: an unknown item is NOT_FOUND, anything else
 * SERVICE_UNAVAILABLE, so pages can say the marketplace cannot be reached.
 */
export default defineService(({ config }) => {
  const client = createCatalogClient({
    url: config.plugin.get('catalog.url', defaultMarketplaceUrl),
  });
  const guard = async <T>(
    run: () => Promise<T>,
    notFound = 'This item is not in the marketplace.',
  ): Promise<T> => {
    try {
      return await run();
    } catch (error) {
      if (error instanceof CatalogRequestError && error.code === 'NOT_FOUND')
        throw new OperationError('NOT_FOUND', notFound);
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      console.warn('[marketplace] The marketplace could not be read.', error);
      throw new OperationError('SERVICE_UNAVAILABLE', 'The marketplace cannot be reached.');
    }
  };
  return {
    items: (query: ItemQuery, signal?: AbortSignal) => guard(() => client.items(query, signal)),
    item: (id: string, version?: string, signal?: AbortSignal) =>
      guard(() => client.item(id, version, signal)),
    publisher: (id: string, signal?: AbortSignal) =>
      guard(() => client.publisher(id, signal), 'This publisher is not in the marketplace.'),
    artifact: (listing: Listing, signal?: AbortSignal) =>
      guard(() => client.artifact(listing, signal)),
  };
});
