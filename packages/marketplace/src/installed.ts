// What this app has from the marketplace, worked out where the app runs: its packages from the
// runtime inventory, and a list narrowed to installed items or those with an update. Pure
// functions; the in-app pages and `marketplace.items` use them.
import semver from 'semver';
import type { Facet, ItemCard, ItemsView } from './catalog-views.js';
import type { InstallFilter } from './filters.js';
import type { Listing } from '@bitakit/marketplace-format';

/** An npm package the app has, as its runtime inventory names it. */
export type InstalledPackage = { readonly name: string; readonly version: string };

/** What `inventoryPackages` reads of a runtime inventory (`useRuntimeInventory`). */
type InventoryLike = {
  readonly static: {
    readonly plugins: readonly {
      readonly package?: { readonly name: string; readonly version: string | null } | null;
      readonly selected?: boolean | null;
    }[];
  };
};

/**
 * The npm packages behind the app's plugins, each once, with their versions; copies the build
 * did not select and packages without a version are left out.
 */
export function inventoryPackages(inventory: InventoryLike): InstalledPackage[] {
  const found = new Map<string, string>();
  for (const plugin of inventory.static.plugins)
    if (plugin.selected !== false && plugin.package?.version)
      found.set(plugin.package.name.toLowerCase(), plugin.package.version);
  return [...found].map(([name, version]) => ({ name, version }));
}

type PackageItem = Pick<ItemCard, 'install'> & {
  readonly package?: ItemCard['package'];
  readonly artifact?: Listing['artifact'];
};

/**
 * An item with its state as a package of this app: `installed`, or `update` when the marketplace
 * names a newer npm version than the app has. Items that are no package of the app keep theirs.
 * A package is always `removable`: its page shows the steps to remove it from the app's code.
 */
export function withPackageState<T extends PackageItem>(
  item: T,
  packages: readonly InstalledPackage[],
): T {
  const npm = item.package ?? (item.artifact?.type === 'npm' ? item.artifact : undefined);
  if (!npm) return item;
  const name = npm.name.toLowerCase();
  const installed = packages.find((entry) => entry.name.toLowerCase() === name)?.version;
  if (!installed) return item;
  return {
    ...item,
    install:
      semver.valid(installed) && semver.valid(npm.version) && semver.gt(npm.version, installed)
        ? { state: 'update', installed, removable: true }
        : {
            state: 'installed',
            ...(installed !== npm.version ? { installed } : {}),
            removable: true,
          },
  };
}

const isInstalled = (item: Pick<ItemCard, 'install'>) =>
  item.install?.state === 'installed' || item.install?.state === 'update';

/**
 * The list with the install facet (`facets.install`: all items, those installed and those with
 * an update) and, with a filter, only those items. The counts are taken before the filter.
 */
export function installedView(view: ItemsView, filter?: InstallFilter | null): ItemsView {
  const install: Facet[] = [
    { id: 'all', label: 'All items', count: view.items.length },
    { id: 'installed', label: 'Installed', count: view.items.filter(isInstalled).length },
    {
      id: 'update',
      label: 'Update available',
      count: view.items.filter((item) => item.install?.state === 'update').length,
    },
  ];
  const items =
    filter === 'installed'
      ? view.items.filter(isInstalled)
      : filter === 'update'
        ? view.items.filter((item) => item.install?.state === 'update')
        : view.items;
  return { ...view, items, facets: { ...view.facets, install } };
}
