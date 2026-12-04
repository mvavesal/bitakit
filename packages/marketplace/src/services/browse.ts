import { defineService } from '@bitakit/core';
import { apiPaths, createCatalogClient, defaultMarketplaceUrl } from '../api.js';
import type { ItemsView } from '../catalog-views.js';
import type { InstallWay } from '../install-ways.js';
import type { ItemPageData } from '../ui/components/item-detail.js';

type Status = 'idle' | 'loading' | 'ready' | 'error';
type State = {
  list: { view: ItemsView | null; status: Status; error: string };
  item: { data: ItemPageData | null; key: string; status: Status; error: string };
};
export type ListQuery = {
  scope?: 'all' | 'product' | 'general';
  installWay?: InstallWay[];
  kind?: string[];
  category?: string[];
  contains?: string[];
  q?: string;
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * The browser's copy of what the marketplace page shows: the list for the current filters and
 * the open item. A newer load wins over an older one still on its way.
 *
 * Where it reads: through the plugin's server operations when the app publishes them
 * (`server.publish: ['marketplace.*']`); they add this organization's install state and the
 * installs. Without them the page is browse-only: it reads the marketplace's public API straight
 * from the browser, for this app's product (`application.bundle`), and offers downloads instead of
 * installs. Both leave packages out when the config `catalog.packages` is false.
 */
export default defineService(({ store, remote, config, application }) => {
  const state = store<State>({
    list: { view: null, status: 'idle', error: '' },
    item: { data: null, key: '', status: 'idle', error: '' },
  });
  // `remote` holds only the operations the app publishes; an app without any gets a stand-in
  // that has no own keys, so this is false there too.
  const served = Object.hasOwn(remote, 'marketplace');
  /** The marketplace's address; its files (pictures, downloads) load from there. */
  const url = config.plugin.get('catalog.url', defaultMarketplaceUrl);
  /** `false` on an app whose people cannot build it: its lists leave packages out. */
  const packages = config.plugin.get<boolean>('catalog.packages', true) !== false;
  const catalog = served ? undefined : createCatalogClient({ url });
  let listRun = 0;
  let itemRun = 0;

  const readList = (query: ListQuery) =>
    catalog
      ? catalog.items({ ...query, product: application.bundle, packages })
      : remote.marketplace.items(query);
  const readItem = async (id: string, version?: string): Promise<ItemPageData> => {
    if (!catalog) return remote.marketplace.item({ id, version });
    // The listing record is for installers; a browse-only page never needs it.
    const { listing: _listing, ...data } = await catalog.item(id, version);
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

  async function item(id: string, version?: string) {
    const run = ++itemRun;
    const key = `${id}@${version ?? ''}`;
    state.set((current) => ({
      ...current,
      item: {
        data: current.item.key === key ? current.item.data : null,
        key,
        status: 'loading',
        error: '',
      },
    }));
    try {
      const data = await readItem(id, version);
      if (run === itemRun)
        state.set((current) => ({ ...current, item: { data, key, status: 'ready', error: '' } }));
    } catch (error) {
      if (run === itemRun)
        state.set((current) => ({
          ...current,
          item: { data: null, key, status: 'error', error: message(error) },
        }));
    }
  }

  /** Reads the open item again when it is this one, so its page shows its new state. */
  const reread = (id: string) => {
    const open = state.get().item;
    if (open.data?.id === id) void item(id, open.key.split('@')[1] || undefined);
  };

  /** Installs, then reads the item again so its page shows the new state. Needs `served`. */
  async function install(input: { id: string; version: string }) {
    if (!served)
      throw new Error('This app installs nothing from the marketplace; download the item instead.');
    const result = await remote.marketplace.install(input);
    reread(input.id);
    return result;
  }

  /**
   * Uninstalls an item this organization has, then reads it again. Needs `served`; a package is
   * removed from the app's code instead (its page shows the steps).
   */
  async function uninstall(input: { id: string }) {
    if (!served) throw new Error('This app uninstalls nothing from the marketplace.');
    const result = await remote.marketplace.uninstall(input);
    reread(input.id);
    return result;
  }

  /** The download address of an item's file, on the marketplace itself; none for npm packages. */
  const download = (data: ItemPageData) =>
    data.artifact.type === 'file'
      ? new URL(apiPaths.file(data.id, data.version, data.artifact.path), url).href
      : undefined;

  return { state, served, url, list, item, install, uninstall, download };
});
