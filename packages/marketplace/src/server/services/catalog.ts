import { defineService, OperationError } from '@bitakit/core/server';
import {
  CatalogRequestError,
  createCatalogClient,
  defaultMarketplaceUrl,
  type ProductQuery,
} from '../../api.js';
import type { Listing } from '../../listing.js';

/**
 * The marketplace's API (`/v1`) for this app, read on the server: the browser never talks to the
 * marketplace. Answers become operation errors: an unknown product is NOT_FOUND, anything else
 * SERVICE_UNAVAILABLE, so pages can say the marketplace cannot be reached.
 */
export default defineService(({ config }) => {
  const client = createCatalogClient({
    url: config.plugin.get('catalog.url', defaultMarketplaceUrl),
  });
  const guard = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
      return await run();
    } catch (error) {
      if (error instanceof CatalogRequestError && error.code === 'NOT_FOUND')
        throw new OperationError('NOT_FOUND', 'This product is not in the marketplace.');
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      console.warn('[marketplace] The marketplace could not be read.', error);
      throw new OperationError('SERVICE_UNAVAILABLE', 'The marketplace cannot be reached.');
    }
  };
  return {
    products: (query: ProductQuery, signal?: AbortSignal) =>
      guard(() => client.products(query, signal)),
    product: (id: string, version?: string, signal?: AbortSignal) =>
      guard(() => client.product(id, version, signal)),
    artifact: (listing: Listing, signal?: AbortSignal) =>
      guard(() => client.artifact(listing, signal)),
  };
});
