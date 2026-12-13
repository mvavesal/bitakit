import { defineService, isOperationError } from '@bitakit/core';
import { apiPaths, createCatalogClient, defaultMarketplaceUrl } from '../api.js';
import type { ItemCard, ItemsView, PublisherProfile } from '../catalog-views.js';
import type { InstallWay } from '@bitakit/marketplace-format';
import { withPackageState, type InstalledPackage } from '../installed.js';
import type { ItemPageData } from '../ui/components/item-detail.js';

type Status = 'unauthorized' | 'idle' | 'loading' | 'ready' | 'error';
type State = {
  /** The last list asked for; `key` is its query (JSON), so a page can tell its own list. */
  list: { view: ItemsView | null; key: string; status: Status; error: string };
  item: { data: ItemPageData | null; key: string; status: Status; error: string };
  /** The open publisher page's profile. */
  publisher: { data: PublisherProfile | null; key: string; status: Status; error: string };
  /** A publisher's items for the "More from" row of an item page; empty while loading or failed. */
  more: { key: string; items: ItemCard[] };
  /** How many items have an update; the badge of `marketplace.open`. */
  updates: { count: number; status: Status };
};
export type ListQuery = {
  scope?: 'all' | 'product' | 'general';
  installWay?: InstallWay[];
  artifact?: string[];
  kind?: string[];
  category?: string[];
  contains?: string[];
  q?: string;
  /** Only this publisher's items (its page and the "More from" row). */
  publisher?: string;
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
 *
 * `updates` counts the items with an update for the badge of `marketplace.open`; the plugin's
 * provider (`ui/providers/updates.tsx`) starts it with the app's packages.
 */
export default defineService(({ store, remote, config, application }) => {
  const state = store<State>({
    list: { view: null, key: '', status: 'idle', error: '' },
    item: { data: null, key: '', status: 'idle', error: '' },
    publisher: { data: null, key: '', status: 'idle', error: '' },
    more: { key: '', items: [] },
    updates: { count: 0, status: 'idle' },
  });
  // `remote` holds only the operations the app publishes; an app without any gets a stand-in
  // that has no own keys, so this is false there too.
  const served = Object.hasOwn(remote, 'marketplace');
  const expired = (error: unknown) =>
    served && isOperationError(error) && error.code === 'UNAUTHORIZED';
  const failure = (error: unknown) =>
    expired(error)
      ? { status: 'unauthorized' as const, error: '' }
      : { status: 'error' as const, error: message(error) };
  /** The marketplace's address; its files (pictures, downloads) load from there. */
  const url = config.plugin.get('catalog.url', defaultMarketplaceUrl);
  /** `false` on an app whose people cannot build it: its lists leave packages out. */
  const packages = config.plugin.get<boolean>('catalog.packages', true) !== false;
  /** `false` turns the update count, and with it the badge of `marketplace.open`, off. */
  const updatesOn = config.plugin.get<boolean>('catalog.updates', true) !== false;
  const catalog = served ? undefined : createCatalogClient({ url });
  let listRun = 0;
  let itemRun = 0;
  let updatesRun = 0;
  /** The packages of the last check, so an install or uninstall can count again. */
  let checked: readonly InstalledPackage[] | undefined;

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

  const readPublisher = async (id: string): Promise<PublisherProfile> =>
    catalog ? (await catalog.publisher(id)).publisher : remote.marketplace.publisher({ id });
  let publisherRun = 0;
  let moreRun = 0;

  /** Reads a publisher's profile into `state.publisher`, for its page; a newer call wins. */
  async function publisher(id: string) {
    const run = ++publisherRun;
    state.set((current) => ({
      ...current,
      publisher: {
        data: current.publisher.key === id ? current.publisher.data : null,
        key: id,
        status: 'loading',
        error: '',
      },
    }));
    try {
      const data = await readPublisher(id);
      if (run === publisherRun)
        state.set((current) => ({
          ...current,
          publisher: { data, key: id, status: 'ready', error: '' },
        }));
    } catch (error) {
      if (run === publisherRun)
        state.set((current) => ({
          ...current,
          publisher: { data: null, key: id, ...failure(error) },
        }));
    }
  }

  /**
   * Reads a publisher's items into `state.more`, for the "More from" row of an item page. Apart
   * from `list`, so the marketplace's list stays as it was; a failure leaves the row out.
   */
  async function more(id: string) {
    const run = ++moreRun;
    if (state.get().more.key !== id)
      state.set((current) => ({ ...current, more: { key: id, items: [] } }));
    try {
      const view = await readList({ publisher: id });
      if (run === moreRun)
        state.set((current) => ({ ...current, more: { key: id, items: view.items } }));
    } catch {
      if (run === moreRun) state.set((current) => ({ ...current, more: { key: id, items: [] } }));
    }
  }

  async function list(query: ListQuery = {}) {
    const run = ++listRun;
    const key = JSON.stringify(query);
    state.set((current) => ({
      ...current,
      list: { ...current.list, key, status: 'loading', error: '' },
    }));
    try {
      const view = await readList(query);
      if (run === listRun)
        state.set((current) => ({ ...current, list: { view, key, status: 'ready', error: '' } }));
    } catch (error) {
      if (run === listRun)
        state.set((current) => ({
          ...current,
          list: { view: expired(error) ? null : current.list.view, key, ...failure(error) },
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
          item: { data: null, key, ...failure(error) },
        }));
    }
  }

  /** Reads the open item again when it is this one, so its page shows its new state. */
  const reread = (id: string) => {
    const open = state.get().item;
    if (open.data?.id === id) void item(id, open.key.split('@')[1] || undefined);
  };

  /**
   * Counts the items with an update into `state.updates`: Instant items from this organization's
   * install state (served operations only), packages by matching `installed`, the app's packages
   * from its runtime inventory (`inventoryPackages`). Loads the whole list once; a newer check
   * wins. Failures leave the count as it was. Off with the config `catalog.updates: false`.
   */
  async function checkUpdates(installed: readonly InstalledPackage[]) {
    if (!updatesOn) return;
    checked = installed;
    const run = ++updatesRun;
    state.set((current) => ({ ...current, updates: { ...current.updates, status: 'loading' } }));
    try {
      // Browse-only, only packages can have an update: Instant items have no install state.
      const view = served
        ? await remote.marketplace.items({})
        : packages && installed.length && catalog
          ? await catalog.items({ product: application.bundle, packages, installWay: ['build'] })
          : undefined;
      const count = (view?.items ?? []).filter(
        (item) => withPackageState(item, installed).install?.state === 'update',
      ).length;
      if (run === updatesRun)
        state.set((current) => ({ ...current, updates: { count, status: 'ready' } }));
    } catch {
      if (run === updatesRun)
        state.set((current) => ({ ...current, updates: { ...current.updates, status: 'error' } }));
    }
  }
  /** Counts again after an install or uninstall, once a check has run. */
  const recount = () => {
    if (checked) void checkUpdates(checked);
  };

  // A mutation can be the first call after expiry. Remove the old organization's item
  // instead of leaving an install button that will keep failing.
  const refused = (error: unknown): never => {
    if (expired(error)) {
      ++itemRun;
      state.set((current) => ({
        ...current,
        item: { key: current.item.key, data: null, ...failure(error) },
      }));
    }
    throw error;
  };
  /** Installs, then reads the item again so its page shows the new state. Needs `served`. */
  async function install(input: { id: string; version: string }) {
    if (!served)
      throw new Error('This app installs nothing from the marketplace; download the item instead.');
    const result = await remote.marketplace.install(input).catch(refused);
    reread(input.id);
    recount();
    return result;
  }

  /**
   * Uninstalls an item this organization has, then reads it again. Needs `served`; a package is
   * removed from the app's code instead (its page shows the steps).
   */
  async function uninstall(input: { id: string }) {
    if (!served) throw new Error('This app uninstalls nothing from the marketplace.');
    const result = await remote.marketplace.uninstall(input).catch(refused);
    reread(input.id);
    recount();
    return result;
  }

  /** The download address of an item's file, on the marketplace itself; none for npm packages. */
  const download = (data: ItemPageData) =>
    data.artifact.type === 'file'
      ? new URL(apiPaths.file(data.id, data.version, data.artifact.path), url).href
      : undefined;

  return {
    state,
    served,
    url,
    list,
    item,
    publisher,
    more,
    install,
    uninstall,
    download,
    checkUpdates,
  };
});
