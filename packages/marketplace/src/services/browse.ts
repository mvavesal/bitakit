import { defineService } from '@bitakit/core';
import { apiPaths, createCatalogClient, defaultMarketplaceUrl } from '../api.js';
import type { ProductsView } from '../catalog-views.js';
import type { ProductPageData } from '../ui/components/product-detail.js';

type Status = 'idle' | 'loading' | 'ready' | 'error';
type State = {
  list: { view: ProductsView | null; status: Status; error: string };
  product: { data: ProductPageData | null; key: string; status: Status; error: string };
};
export type ListQuery = {
  scope?: 'all' | 'app' | 'general';
  kind?: string[];
  category?: string[];
  contains?: string[];
  q?: string;
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * The browser's copy of what the marketplace page shows: the list for the current filters and
 * the open product. A newer load wins over an older one still on its way.
 *
 * Where it reads: through the plugin's server operations when the app publishes them
 * (`server.publish: ['marketplace.*']`); they add this organization's install state and the
 * installs. Without them the page is browse-only: it reads the marketplace's public API straight
 * from the browser, for this app (`application.bundle`), and offers downloads instead of
 * installs.
 */
export default defineService(({ store, remote, config, application }) => {
  const state = store<State>({
    list: { view: null, status: 'idle', error: '' },
    product: { data: null, key: '', status: 'idle', error: '' },
  });
  // `remote` holds only the operations the app publishes; an app without any gets a stand-in
  // that has no own keys, so this is false there too.
  const served = Object.hasOwn(remote, 'marketplace');
  /** The marketplace's address; its files (pictures, downloads) load from there. */
  const url = config.plugin.get('catalog.url', defaultMarketplaceUrl);
  const catalog = served ? undefined : createCatalogClient({ url });
  let listRun = 0;
  let productRun = 0;

  const readList = (query: ListQuery) =>
    catalog
      ? catalog.products({ ...query, app: application.bundle })
      : remote.marketplace.products(query);
  const readProduct = async (id: string, version?: string): Promise<ProductPageData> => {
    if (!catalog) return remote.marketplace.product({ id, version });
    // The listing record is for installers; a browse-only page never needs it.
    const { listing: _listing, ...data } = await catalog.product(id, version);
    return data;
  };

  async function list(query: ListQuery = {}) {
    const run = ++listRun;
    state.set((current) => ({
      ...current,
      list: { ...current.list, status: 'loading', error: '' },
    }));
    try {
      const view = await readList(query);
      if (run === listRun)
        state.set((current) => ({ ...current, list: { view, status: 'ready', error: '' } }));
    } catch (error) {
      if (run === listRun)
        state.set((current) => ({
          ...current,
          list: { ...current.list, status: 'error', error: message(error) },
        }));
    }
  }

  async function product(id: string, version?: string) {
    const run = ++productRun;
    const key = `${id}@${version ?? ''}`;
    state.set((current) => ({
      ...current,
      product: {
        data: current.product.key === key ? current.product.data : null,
        key,
        status: 'loading',
        error: '',
      },
    }));
    try {
      const data = await readProduct(id, version);
      if (run === productRun)
        state.set((current) => ({
          ...current,
          product: { data, key, status: 'ready', error: '' },
        }));
    } catch (error) {
      if (run === productRun)
        state.set((current) => ({
          ...current,
          product: { data: null, key, status: 'error', error: message(error) },
        }));
    }
  }

  /** Installs, then reads the product again so its page shows the new state. Needs `served`. */
  async function install(input: { id: string; version: string }) {
    if (!served)
      throw new Error(
        'This app installs nothing from the marketplace; download the product instead.',
      );
    const result = await remote.marketplace.install(input);
    const open = state.get().product;
    if (open.data?.id === input.id) void product(input.id, open.key.split('@')[1] || undefined);
    return result;
  }

  /** The download address of a product's file, on the marketplace itself; none for npm packages. */
  const download = (data: ProductPageData) =>
    data.artifact.type === 'file'
      ? new URL(apiPaths.file(data.id, data.version, data.artifact.path), url).href
      : undefined;

  return { state, served, url, list, product, install, download };
});
