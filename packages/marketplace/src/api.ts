// The marketplace's public, read-only HTTP API, version 1: its paths, its answers and a small client.
// The marketplace app serves it; an app's marketplace plugin reads it on the server. JSON only, GET
// only, cacheable; the file route serves the files a listing names.
import type {
  ItemDetail,
  ItemFilters,
  ItemsView,
  ProductCard,
  PublisherProfile,
  Scope,
} from './catalog-views.js';
import type { Listing } from '@bitakit/marketplace-format';

export type ProductsAnswer = { readonly products: ProductCard[] };
export type ItemsAnswer = ItemsView;
/** One item version: what pages show, its README text when it has one, and its listing record. */
export type ItemAnswer = ItemDetail & { readonly readme: string | null; readonly listing: Listing };
/** A publisher's public profile (`/v1/publishers/<id>`). */
export type PublisherAnswer = { readonly publisher: PublisherProfile };
/** What `/v1/items` accepts; the same keys as the marketplace's own filter URLs. */
export type ItemQuery = ItemFilters;

/** The BitaKit marketplace's address; an app reads another one through its `catalog.url` config. */
export const defaultMarketplaceUrl = 'https://marketplace.bitakit.app';

const encodeId = (id: string) => id.split('/').map(encodeURIComponent).join('/');

/** The API's paths, relative to the marketplace's address. */
export const apiPaths = {
  products: () => '/v1/products',
  items: (query: ItemQuery = {}) => {
    const search = new URLSearchParams();
    if (query.product) search.set('product', query.product);
    if (query.packages === false) search.set('packages', 'false');
    if (query.starters === true) search.set('starters', 'true');
    if (query.scope && query.scope !== 'all') search.set('scope', query.scope);
    if (query.publisher) search.set('publisher', query.publisher);
    // Lists are comma-separated, as nuqs writes them; ids never contain commas.
    for (const key of ['installWay', 'artifact', 'kind', 'category', 'contains'] as const)
      if (query[key]?.length) search.set(key, query[key]!.join(','));
    if (query.q) search.set('q', query.q);
    const text = search.toString();
    return `/v1/items${text ? `?${text}` : ''}`;
  },
  item: (id: string, version?: string) =>
    `/v1/items/${encodeId(id)}${version ? `?version=${encodeURIComponent(version)}` : ''}`,
  publisher: (id: string) => `/v1/publishers/${encodeURIComponent(id)}`,
  /** A file the listing names (README, images, the artifact). */
  file: (id: string, version: string, name: string) =>
    `/files/${encodeId(id)}/${encodeURIComponent(version)}/${name.split('/').map(encodeURIComponent).join('/')}`,
};

/** The API's error answer; `code` is `NOT_FOUND` or `BAD_REQUEST`. */
export type ApiError = { readonly error: { readonly code: string; readonly message: string } };

export class CatalogRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'CatalogRequestError';
  }
}

export type CatalogClient = {
  products(signal?: AbortSignal): Promise<ProductsAnswer>;
  items(query?: ItemQuery, signal?: AbortSignal): Promise<ItemsAnswer>;
  /** Fails with a `CatalogRequestError` (`NOT_FOUND`) for an unknown item or version. */
  item(id: string, version?: string, signal?: AbortSignal): Promise<ItemAnswer>;
  /** Fails with a `CatalogRequestError` (`NOT_FOUND`) for a publisher with no profile and no items. */
  publisher(id: string, signal?: AbortSignal): Promise<PublisherAnswer>;
  /** The listing's artifact file, checked against its sha256; npm artifacts have no file. */
  artifact(listing: Listing, signal?: AbortSignal): Promise<Uint8Array>;
};

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * A client for one marketplace, `url` its address (`https://marketplace.bitakit.app`). Uses the
 * global `fetch` unless one is given; never sends cookies or credentials.
 */
export function createCatalogClient(options: { url: string; fetch?: typeof fetch }): CatalogClient {
  const base = new URL(options.url);
  if (base.protocol !== 'https:' && base.protocol !== 'http:')
    throw new Error(`The marketplace address must be http or https: ${options.url}`);
  const send = options.fetch ?? fetch;
  const get = async (path: string, signal?: AbortSignal) => {
    const response = await send(new URL(path, base), { signal, credentials: 'omit' });
    if (response.ok) return response;
    const body = (await response.json().catch(() => undefined)) as ApiError | undefined;
    throw new CatalogRequestError(
      response.status,
      body?.error?.code ?? (response.status === 404 ? 'NOT_FOUND' : 'UNAVAILABLE'),
      body?.error?.message ?? `The marketplace answered ${response.status}.`,
    );
  };
  const json = async <T>(path: string, signal?: AbortSignal) =>
    (await (await get(path, signal)).json()) as T;
  return {
    products: (signal) => json(apiPaths.products(), signal),
    items: (query, signal) => json(apiPaths.items(query), signal),
    item: (id, version, signal) => json(apiPaths.item(id, version), signal),
    publisher: (id, signal) => json(apiPaths.publisher(id), signal),
    async artifact(listing, signal) {
      if (listing.artifact.type !== 'file')
        throw new Error(`${listing.id} ${listing.version} is an npm package, not a file.`);
      const bytes = await (
        await get(apiPaths.file(listing.id, listing.version, listing.artifact.path), signal)
      ).arrayBuffer();
      if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== listing.artifact.sha256)
        throw new CatalogRequestError(
          502,
          'INTEGRITY',
          `${listing.id} ${listing.version}: the file does not match its sha256.`,
        );
      return new Uint8Array(bytes);
    },
  };
}

export type { ItemFilters, Scope };
