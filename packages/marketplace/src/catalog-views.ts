// What a marketplace shows, computed from a checked catalog. Pure functions over the resolved
// records: no files, no requests. The marketplace app serves them as its API (`api.ts`), and the
// shared components render them.
import type { Catalog, CatalogProduct, CatalogKind } from './catalog.js';
import type { Trust } from './curation.js';
import type { InstallState } from './installer.js';
import type { Listing } from './listing.js';

/** Which products a list shows: those for the app, those for every BitaKit app, or both. */
export type Scope = 'all' | 'app' | 'general';
export type ProductFilters = {
  /** An app id; without it the list spans every app. */
  app?: string;
  scope?: Scope;
  kind?: readonly string[];
  category?: readonly string[];
  contains?: readonly string[];
  q?: string;
};
export type Facet = { id: string; label: string; count: number };
export type ProductCard = {
  id: string;
  version: string;
  title: string;
  summary: string;
  /** The publisher's id: the product id's prefix. */
  publisher: string;
  /** The marketplace's trust in the publisher (`catalog.publisherTrust`); community by default. */
  trust: Trust;
  kind: { id: string; label: string; installWay: CatalogKind['installWay'] };
  app: { id: string; name: string; range: string };
  categories: { id: string; label: string }[];
  contains: Facet[];
  featured: boolean;
  /**
   * The listing's icon and cover as file paths of this version (`apiPaths.file`); the cover is its
   * first image when it names no cover. Both are optional: components draw a placeholder.
   */
  media: { icon?: string; cover?: string };
  /** Only in an app: whether this app can install the product (from its installers). */
  install?: InstallState;
};
export type ProductsView = {
  products: ProductCard[];
  /** Counts within the app and search, before the kind, category and contents filters. */
  facets: { scope: Facet[]; kinds: Facet[]; categories: Facet[]; contains: Facet[] };
};
export type AppCard = {
  id: string;
  name: string;
  summary: string;
  homepage?: string;
  /** Products for this app, not counting those for every app. */
  products: number;
  kinds: { id: string; label: string }[];
};
export type ProductDetail = ProductCard & {
  versions: string[];
  latest: string;
  needs: Listing['needs'];
  extends: string[];
  artifact: Listing['artifact'];
  files: { readme?: string; icon?: string; cover?: string; images: string[] };
};

const general = '*';
const lower = (value: string) => value.toLocaleLowerCase('en');

/** The newest listing of every product the marketplace may show (not hidden). */
function shown(catalog: Catalog): { product: CatalogProduct; listing: Listing }[] {
  return catalog.products
    .filter((product) => !product.record.hidden && product.listings.length > 0)
    .map((product) => ({ product, listing: product.listings[0]! }));
}

function card(catalog: Catalog, product: CatalogProduct, listing: Listing): ProductCard {
  const kind = catalog.kinds.find((entry) => entry.id === listing.kind)!;
  const app = catalog.apps.find((entry) => entry.id === listing.app.id);
  const publisher = product.id.split('/')[0]!;
  return {
    id: product.id,
    version: listing.version,
    title: listing.title,
    summary: listing.summary,
    publisher,
    trust: catalog.publisherTrust[publisher] ?? 'community',
    kind: { id: kind.id, label: kind.label, installWay: kind.installWay },
    app: {
      id: listing.app.id,
      name: app?.name ?? 'Every BitaKit app',
      range: listing.app.range,
    },
    categories: product.record.categories.flatMap((id) => {
      const category = catalog.categories.find((entry) => entry.id === id);
      return category ? [{ id, label: category.label }] : [];
    }),
    contains: listing.contains.map((entry) => ({
      id: entry.id,
      label: kind.contains.find((known) => known.id === entry.id)?.label ?? entry.id,
      count: entry.count,
    })),
    featured: product.record.featured,
    media: {
      ...(listing.icon ? { icon: listing.icon } : {}),
      ...((listing.cover ?? listing.images[0])
        ? { cover: listing.cover ?? listing.images[0] }
        : {}),
    },
  };
}

/** Apps with the number of their own products and the approved kinds they declare. */
export function appList(catalog: Catalog): AppCard[] {
  const products = shown(catalog);
  return catalog.apps
    .map((app) => ({
      id: app.id,
      name: app.name,
      summary: app.summary,
      ...(app.homepage ? { homepage: app.homepage } : {}),
      products: products.filter(({ listing }) => listing.app.id === app.id).length,
      kinds: catalog.kinds
        .filter((kind) => kind.owner === app.id && kind.status === 'approved')
        .map(({ id, label }) => ({ id, label })),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

function count(values: { id: string; label: string }[]): Facet[] {
  const facets = new Map<string, Facet>();
  for (const { id, label } of values) {
    const facet = facets.get(id) ?? { id, label, count: 0 };
    facet.count += 1;
    facets.set(id, facet);
  }
  return [...facets.values()].sort((a, b) => a.label.localeCompare(b.label, 'en'));
}

/**
 * The products a list shows. Within one filter any value matches (OR); different filters all apply
 * (AND). Featured products come first, then by title.
 */
export function findProducts(catalog: Catalog, filters: ProductFilters = {}): ProductsView {
  const scope = filters.scope ?? 'all';
  const words = lower(filters.q ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const appOf = (card: ProductCard) => card.app.id;
  const base = shown(catalog)
    .map(({ product, listing }) => card(catalog, product, listing))
    .filter((card) =>
      filters.app ? appOf(card) === filters.app || appOf(card) === general : true,
    );
  const searched = base.filter((card) => {
    if (!words.length) return true;
    const text = lower(
      [
        card.title,
        card.summary,
        card.kind.label,
        ...card.categories.map((category) => category.label),
        ...card.contains.map((entry) => entry.label),
      ].join(' '),
    );
    return words.every((word) => text.includes(word));
  });
  const inScope = searched.filter((card) =>
    scope === 'general'
      ? appOf(card) === general
      : scope === 'app'
        ? appOf(card) !== general
        : true,
  );
  const any = (selected: readonly string[] | undefined, values: string[]) =>
    !selected?.length || selected.some((value) => values.includes(value));
  const products = inScope
    .filter((card) => any(filters.kind, [card.kind.id]))
    .filter((card) =>
      any(
        filters.category,
        card.categories.map((category) => category.id),
      ),
    )
    .filter((card) =>
      any(
        filters.contains,
        card.contains.map((entry) => entry.id),
      ),
    )
    .sort(
      (a, b) => Number(b.featured) - Number(a.featured) || a.title.localeCompare(b.title, 'en'),
    );
  const appName = filters.app
    ? (catalog.apps.find((app) => app.id === filters.app)?.name ?? filters.app)
    : 'one app';
  return {
    products,
    facets: {
      scope: [
        {
          id: 'app',
          label: `For ${appName}`,
          count: searched.filter((card) => appOf(card) !== general).length,
        },
        {
          id: 'general',
          label: 'For every BitaKit app',
          count: searched.filter((card) => appOf(card) === general).length,
        },
      ],
      kinds: count(inScope.map((card) => ({ id: card.kind.id, label: card.kind.label }))),
      categories: count(inScope.flatMap((card) => card.categories)),
      contains: count(inScope.flatMap((card) => card.contains)),
    },
  };
}

/** One product at a version (the newest by default), or undefined when it is unknown or hidden. */
export function productDetail(
  catalog: Catalog,
  id: string,
  version?: string,
): ProductDetail | undefined {
  const product = catalog.products.find((entry) => entry.id === id);
  if (!product || product.record.hidden || !product.listings.length) return undefined;
  const listing = version
    ? product.listings.find((entry) => entry.version === version)
    : product.listings[0];
  if (!listing) return undefined;
  return {
    ...card(catalog, product, listing),
    versions: product.listings.map((entry) => entry.version),
    latest: product.listings[0]!.version,
    needs: listing.needs,
    extends: listing.extends,
    artifact: listing.artifact,
    files: {
      ...(listing.readme ? { readme: listing.readme } : {}),
      ...(listing.icon ? { icon: listing.icon } : {}),
      ...(listing.cover ? { cover: listing.cover } : {}),
      images: listing.images,
    },
  };
}

/** The files a listing names: only these may be served for it. */
export function listingFiles(listing: Listing): string[] {
  return [
    listing.readme,
    listing.icon,
    listing.cover,
    ...listing.images,
    listing.artifact.type === 'file' ? listing.artifact.path : undefined,
  ].filter((file): file is string => typeof file === 'string');
}
