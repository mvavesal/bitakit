// What a marketplace shows, computed from a checked catalog. Pure functions over the resolved
// records: no files, no requests. The marketplace app serves them as its API (`api.ts`), and the
// shared components render them.
import type { Catalog, CatalogItem, CatalogKind } from './catalog.js';
import {
  installWays,
  type InstallWay,
  type Listing,
  type ListingPermissions,
  type PageContent,
  type ProductPlugin,
  type Trust,
} from '@bitakit/marketplace-format';
import type { InstallState } from './installer.js';

/** Which items a list shows: those for the product, those for every BitaKit app, or both. */
export type Scope = 'all' | 'product' | 'general';
export type ItemFilters = {
  /** A product id; without it the list spans every product. */
  product?: string;
  /**
   * `false` leaves packages (`build` kinds) out of the list and all its counts: for an app whose
   * people cannot build it, such as a shared cloud. Set by the app, never by a person's filter.
   */
  packages?: boolean;
  /**
   * `true` adds starters (`create` kinds: whole apps to start from) to the list and its counts.
   * Only a marketplace's own pages ask for them: an app has no use for another app, and a client
   * released before starters cannot show one. Never a person's filter.
   */
  starters?: boolean;
  scope?: Scope;
  /**
   * A publisher's id (the prefix of its items' ids): only its items, as its page lists them. Set by
   * that page, never by a person's filter.
   */
  publisher?: string;
  /** The item types (`installWays`) a person picked. */
  installWay?: readonly InstallWay[];
  artifact?: readonly string[];
  kind?: readonly string[];
  category?: readonly string[];
  contains?: readonly string[];
  q?: string;
};
export type Facet = { id: string; label: string; count: number };
export type ItemCard = {
  id: string;
  version: string;
  title: string;
  summary: string;
  /** The publisher's id: the item id's prefix. */
  publisher: string;
  /** The marketplace's trust in the publisher (`catalog.publisherTrust`); community by default. */
  trust: Trust;
  kind: { id: string; label: string; installWay: CatalogKind['installWay'] };
  product: { id: string; name: string; range: string };
  categories: { id: string; label: string }[];
  contains: Facet[];
  skills?: Listing['skills'];
  extensions?: Listing['extensions'];
  /** A full-text result can come from supporting documentation alone. */
  matchSource?: 'listing' | 'readme';
  featured: boolean;
  /**
   * The listing's icon and cover as file paths of this version (`apiPaths.file`); the cover is its
   * first image when it names no cover. Both are optional.
   */
  media: { icon?: string; cover?: string };
  /** A package's npm name and version (npm artifacts only), so an app can tell it has it. */
  package?: { name: string; version: string };
  /** Only in an app: whether this app can install the item (from its installers). */
  install?: InstallState;
};
export type ItemsView = {
  items: ItemCard[];
  /**
   * Counts within the product and search, before the type, kind, category and contents filters.
   * `installWays` counts the item types (labels from `installWays`); a marketplace older than the
   * type filter leaves it out.
   */
  facets: {
    scope: Facet[];
    installWays?: Facet[];
    artifacts?: Facet[];
    kinds: Facet[];
    categories: Facet[];
    contains: Facet[];
    /**
     * Only in an app (`installedView`): all items (`all`), those it has installed (`installed`)
     * and those with an update (`update`), counted before the install filter.
     */
    install?: Facet[];
  };
};
/**
 * A publisher's public profile, for its page (`/v1/publishers/<id>`): who it is, what it writes
 * about itself and how many items the marketplace shows for it.
 */
export type PublisherProfile = {
  /** The publisher's id: its organization's slug and the prefix of its items' ids. */
  id: string;
  name: string;
  /** The address of its organization's logo, if it has one. */
  logo: string | null;
  trust: Trust;
  /** A few sentences the publisher writes about itself: plain text, paragraphs by blank lines. */
  bio: string | null;
  /** Its website, an https address. */
  website: string | null;
  /** How many items the marketplace shows for it, in every product. */
  items: number;
};
export type ProductCard = {
  id: string;
  name: string;
  summary: string;
  homepage?: string;
  /** Items for this product, not counting those for every app. */
  items: number;
  kinds: { id: string; label: string }[];
};
/**
 * A plugin an item needs, named and linked by its product's profile when the product lists it
 * (`name`, `summary`, `docs`); otherwise only its id and range.
 */
export type RequiredPlugin = {
  id: string;
  range?: string;
  name?: string;
  summary?: string;
  docs?: string;
};
export type ItemDetail = ItemCard & {
  versions: string[];
  latest: string;
  needs: { plugins: RequiredPlugin[]; setup: string[] };
  extends: string[];
  /** The listing's documentation link. */
  docs?: string;
  /** A package's permissions (`adds`, `checks`); missing when the marketplace has no record. */
  permissions?: ListingPermissions;
  artifact: Listing['artifact'];
  files: {
    readme?: string;
    icon?: string;
    cover?: string;
    images: string[];
    /** MP4 videos with their optional poster pictures, shown before the pictures. */
    videos: { path: string; poster?: string }[];
  };
};

const general = '*';
const lower = (value: string) => value.toLocaleLowerCase('en');

/** The newest listing of every item the marketplace may show (not hidden). */
function shown(catalog: Catalog): { item: CatalogItem; listing: Listing }[] {
  return catalog.items
    .filter((item) => !item.record.hidden && item.listings.length > 0)
    .map((item) => ({ item, listing: item.listings[0]! }));
}

/** What an item's page shows: its own page record, else the page fields of the given listing. */
const pageOf = (item: CatalogItem, listing: Listing): PageContent => item.page ?? listing;

function card(catalog: Catalog, item: CatalogItem, listing: Listing): ItemCard {
  const page = pageOf(item, listing);
  const kind = catalog.kinds.find((entry) => entry.id === listing.kind)!;
  const product = catalog.products.find((entry) => entry.id === listing.product.id);
  const publisher = item.id.split('/')[0]!;
  return {
    id: item.id,
    version: listing.version,
    title: page.title,
    summary: page.summary,
    publisher,
    trust: catalog.publisherTrust[publisher] ?? 'community',
    kind: { id: kind.id, label: kind.label, installWay: kind.installWay },
    product: {
      id: listing.product.id,
      name: product?.name ?? 'Every BitaKit app',
      range: listing.product.range,
    },
    categories: item.record.categories.flatMap((id) => {
      const category = catalog.categories.find((entry) => entry.id === id);
      return category ? [{ id, label: category.label }] : [];
    }),
    contains: listing.contains.map((entry) => ({
      id: entry.id,
      label: kind.contains.find((known) => known.id === entry.id)?.label ?? entry.id,
      count: entry.count,
    })),
    ...(listing.extensions?.length ? { extensions: listing.extensions } : {}),
    ...(listing.skills?.length ? { skills: listing.skills } : {}),
    featured: item.record.featured,
    ...(listing.artifact.type === 'npm'
      ? { package: { name: listing.artifact.name, version: listing.artifact.version } }
      : {}),
    media: {
      ...(page.icon ? { icon: page.icon } : {}),
      ...((page.cover ?? page.images[0]) ? { cover: page.cover ?? page.images[0] } : {}),
    },
  };
}

/** Products with the number of their own items and the approved kinds they declare. */
export function productList(catalog: Catalog): ProductCard[] {
  const items = shown(catalog);
  return catalog.products
    .map((product) => ({
      id: product.id,
      name: product.name,
      summary: product.summary,
      ...(product.homepage ? { homepage: product.homepage } : {}),
      items: items.filter(({ listing }) => listing.product.id === product.id).length,
      kinds: catalog.kinds
        .filter((kind) => kind.owner === product.id && kind.status === 'approved')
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
 * The items a list shows. Within one filter any value matches (OR); different filters all apply
 * (AND). Featured items come first, then by title.
 */
export function findItems(catalog: Catalog, filters: ItemFilters = {}): ItemsView {
  const scope = filters.scope ?? 'all';
  const words = lower(filters.q ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const productOf = (card: ItemCard) => card.product.id;
  const base = shown(catalog)
    .map(({ item, listing }) => card(catalog, item, listing))
    .filter((card) =>
      filters.product ? productOf(card) === filters.product || productOf(card) === general : true,
    )
    .filter((card) => filters.packages !== false || card.kind.installWay !== 'build')
    .filter((card) => filters.starters === true || card.kind.installWay !== 'create')
    .filter((card) => !filters.publisher || card.publisher === filters.publisher);
  const searched = base.filter((card) => {
    if (!words.length) return true;
    const text = lower(
      [
        card.id,
        card.package?.name ?? 'downloadable file',
        card.title,
        ...(card.extensions ?? []).flatMap(({ kind, provider, generator }) => [
          kind,
          kind.replace(/[.-]/g, ' '),
          provider,
          ...(generator
            ? [generator.command, generator.command.replaceAll('-', ' '), generator.description]
            : []),
        ]),
        ...(card.skills ?? []).flatMap((skill) => [skill.name, skill.description]),
        card.summary,
        installWays[card.kind.installWay].label,
        card.kind.label,
        ...card.categories.map((category) => category.label),
        ...card.contains.map((entry) => entry.label),
      ].join(' '),
    );
    return words.every((word) => text.includes(word));
  });
  const inScope = searched.filter((card) =>
    scope === 'general'
      ? productOf(card) === general
      : scope === 'product'
        ? productOf(card) !== general
        : true,
  );
  const any = (selected: readonly string[] | undefined, values: string[]) =>
    !selected?.length || selected.some((value) => values.includes(value));
  const items = inScope
    .filter((card) => any(filters.installWay, [card.kind.installWay]))
    .filter((card) => any(filters.artifact, [card.package ? 'npm' : 'file']))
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
  const productName = filters.product
    ? (catalog.products.find((product) => product.id === filters.product)?.name ?? filters.product)
    : 'a product';
  return {
    items,
    facets: {
      scope: [
        {
          id: 'product',
          label: `For ${productName}`,
          count: searched.filter((card) => productOf(card) !== general).length,
        },
        {
          id: 'general',
          label: 'For every BitaKit app',
          count: searched.filter((card) => productOf(card) === general).length,
        },
      ],
      installWays: count(
        inScope.map((card) => ({
          id: card.kind.installWay,
          label: installWays[card.kind.installWay].label,
        })),
      ),
      artifacts: count(
        inScope.map((card) =>
          card.package
            ? { id: 'npm', label: 'npm package' }
            : { id: 'file', label: 'Downloadable file' },
        ),
      ),
      kinds: count(inScope.map((card) => ({ id: card.kind.id, label: card.kind.label }))),
      categories: count(inScope.flatMap((card) => card.categories)),
      contains: count(inScope.flatMap((card) => card.contains)),
    },
  };
}

/**
 * One item at a version (the newest by default), or undefined when it is unknown or hidden. Its
 * title, summary, documentation link and `files` come from the item's own page when it has one,
 * at every version; the facts always come from the version's listing.
 */
export function itemDetail(catalog: Catalog, id: string, version?: string): ItemDetail | undefined {
  const item = catalog.items.find((entry) => entry.id === id);
  if (!item || item.record.hidden || !item.listings.length) return undefined;
  const listing = version
    ? item.listings.find((entry) => entry.version === version)
    : item.listings[0];
  if (!listing) return undefined;
  const page = pageOf(item, listing);
  const product = catalog.products.find((entry) => entry.id === listing.product.id);
  return {
    ...card(catalog, item, listing),
    versions: item.listings.map((entry) => entry.version),
    latest: item.listings[0]!.version,
    needs: {
      plugins: listing.needs.plugins.map((plugin) => named(plugin, product?.plugins)),
      setup: listing.needs.setup,
    },
    extends: listing.extends,
    ...(page.docs ? { docs: page.docs } : {}),
    ...(listing.permissions ? { permissions: listing.permissions } : {}),
    artifact: listing.artifact,
    files: {
      ...(page.readme ? { readme: page.readme } : {}),
      ...(page.icon ? { icon: page.icon } : {}),
      ...(page.cover ? { cover: page.cover } : {}),
      images: page.images,
      videos: page.videos,
    },
  };
}

/** A required plugin with the name, summary and docs link its product gives it, if any. */
function named(
  plugin: Listing['needs']['plugins'][number],
  known: readonly ProductPlugin[] | undefined,
): RequiredPlugin {
  const entry = known?.find((candidate) => candidate.id === plugin.id);
  if (!entry) return plugin;
  return {
    ...plugin,
    name: entry.name,
    ...(entry.summary ? { summary: entry.summary } : {}),
    ...(entry.docs ? { docs: entry.docs } : {}),
  };
}

/**
 * The files a listing names: its page's files and a file artifact. Only these and the files of
 * the item's own page (`pageFiles`) may be served for a version.
 */
export function listingFiles(listing: Listing): string[] {
  return [
    listing.readme,
    listing.icon,
    listing.cover,
    ...listing.images,
    ...listing.videos.flatMap((video) => [video.path, video.poster]),
    listing.artifact.type === 'file' ? listing.artifact.path : undefined,
  ].filter((file): file is string => typeof file === 'string');
}
