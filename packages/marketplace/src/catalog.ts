import semver from 'semver';
import type { z } from 'zod';
import {
  bitakitKinds,
  categorySchema,
  itemRecordSchema,
  kindDecisionsSchema,
  listingSchema,
  pageFiles,
  pageSchema,
  productSchema,
  publisherTrustSchema,
  suggestionsSchema,
  type Category,
  type ItemRecord,
  type Kind,
  type KindStatus,
  type Listing,
  type Page,
  type Product,
  type PublisherTrust,
  type Suggestions,
} from '@bitakit/marketplace-format';

/** A record as read from somewhere; `source` names it in issues, for example a file path. */
export type CatalogEntry = { source: string; value: unknown };
export type CatalogInput = {
  products?: readonly CatalogEntry[];
  categories?: CatalogEntry;
  suggestions?: CatalogEntry;
  kindDecisions?: CatalogEntry;
  /** The marketplace's trust in publishers (`publisherTrustSchema`); without it all are community. */
  publisherTrust?: CatalogEntry;
  items?: readonly {
    id: string;
    record?: CatalogEntry;
    /** The item's own page (`pageSchema`), if its publisher changed it apart from a version. */
    page?: CatalogEntry;
    listings: readonly CatalogEntry[];
  }[];
};
export type CatalogIssue = { source: string; path: readonly PropertyKey[]; message: string };
export type CatalogKind = Kind & { owner: string; status: KindStatus };
export type CatalogItem = {
  id: string;
  record: ItemRecord;
  /** The item's own page; without one the newest listing's page fields are its page. */
  page?: Page;
  listings: Listing[];
};
export type Catalog = {
  products: Product[];
  kinds: CatalogKind[];
  categories: Category[];
  suggestions: Suggestions;
  publisherTrust: PublisherTrust;
  /** Versions newest first. */
  items: CatalogItem[];
};

/**
 * Validates every record and the references between them, and returns the resolved catalog. It never
 * throws for bad data: each problem is an issue naming its source, and records with schema problems
 * are left out of the result. Reading the records (files, a database) is the caller's job.
 */
export function checkCatalog(input: CatalogInput): { catalog: Catalog; issues: CatalogIssue[] } {
  const issues: CatalogIssue[] = [];
  const report = (source: string, path: readonly PropertyKey[], message: string) =>
    issues.push({ source, path, message });
  const parse = <S extends z.ZodType>(schema: S, entry: CatalogEntry): z.output<S> | undefined => {
    const result = schema.safeParse(entry.value);
    if (!result.success)
      for (const issue of result.error.issues) report(entry.source, issue.path, issue.message);
    return result.success ? result.data : undefined;
  };

  const products: Product[] = [];
  const productSource = new Map<string, string>();
  for (const entry of input.products ?? []) {
    const product = parse(productSchema, entry);
    if (!product) continue;
    if (productSource.has(product.id))
      report(entry.source, ['id'], `Product "${product.id}" is declared twice.`);
    else {
      products.push(product);
      productSource.set(product.id, entry.source);
    }
  }

  const decisions = input.kindDecisions
    ? (parse(kindDecisionsSchema, input.kindDecisions) ?? {})
    : {};
  const kinds: CatalogKind[] = bitakitKinds.map((kind) => ({
    ...kind,
    owner: 'bitakit',
    status: 'approved',
  }));
  const formatOwner = new Map<string, string>();
  for (const product of products)
    product.kinds.forEach((kind, index) => {
      if (kinds.some((other) => other.id === kind.id))
        return report(
          productSource.get(product.id)!,
          ['kinds', index, 'id'],
          `Kind "${kind.id}" is declared twice.`,
        );
      kinds.push({ ...kind, owner: product.id, status: decisions[kind.id] ?? 'proposed' });
    });
  for (const kind of kinds)
    for (const format of kind.formats) {
      const other = formatOwner.get(format);
      if (other)
        report(
          `kind ${kind.id}`,
          ['formats'],
          `Format "${format}" already belongs to kind "${other}".`,
        );
      else formatOwner.set(format, kind.id);
    }
  for (const id of Object.keys(decisions))
    if (!kinds.some((kind) => kind.id === id))
      report(input.kindDecisions!.source, [id], `No product declares the kind "${id}".`);

  const publisherTrust = input.publisherTrust
    ? (parse(publisherTrustSchema, input.publisherTrust) ?? {})
    : {};

  const categories: Category[] = [];
  if (input.categories) {
    const list = parse(categorySchema.array(), input.categories) ?? [];
    list.forEach((category, index) => {
      if (categories.some((other) => other.id === category.id))
        report(
          input.categories!.source,
          [index, 'id'],
          `Category "${category.id}" is listed twice.`,
        );
      else categories.push(category);
    });
  }
  const category = (id: string) => categories.find((entry) => entry.id === id);
  const containsIds = new Set(kinds.flatMap((kind) => kind.contains.map((entry) => entry.id)));

  const suggestions: Suggestions = {};
  if (input.suggestions)
    for (const [contains, target] of Object.entries(
      parse(suggestionsSchema, input.suggestions) ?? {},
    )) {
      if (!containsIds.has(contains))
        report(input.suggestions.source, [contains], `No kind lists the contents "${contains}".`);
      else if (!category(target) || category(target)!.archived)
        report(input.suggestions.source, [contains], `"${target}" is not an active category.`);
      else suggestions[contains] = target;
    }

  const items: CatalogItem[] = [];
  for (const item of input.items ?? []) {
    if (items.some((other) => other.id === item.id)) {
      report(item.record?.source ?? item.id, [], `Item "${item.id}" exists twice.`);
      continue;
    }
    const record = item.record ? parse(itemRecordSchema, item.record) : itemRecordSchema.parse({});
    if (!record) continue;
    record.categories.forEach((id, index) => {
      if (!category(id))
        report(item.record!.source, ['categories', index], `Unknown category "${id}".`);
      else if (category(id)!.archived)
        report(item.record!.source, ['categories', index], `Category "${id}" is archived.`);
    });
    const listings: Listing[] = [];
    for (const entry of item.listings) {
      const listing = parse(listingSchema, entry);
      if (!listing) continue;
      const problems = listingProblems(listing, item.id, kinds, products);
      for (const [path, message] of problems) report(entry.source, path, message);
      if (listings.some((other) => other.version === listing.version))
        report(entry.source, ['version'], `Version ${listing.version} exists twice.`);
      else if (!problems.length) listings.push(listing);
    }
    listings.sort((a, b) => semver.rcompare(a.version, b.version));
    const page = item.page ? itemPage(item.id, item.page, listings, parse, report) : undefined;
    items.push({ id: item.id, record, ...(page ? { page } : {}), listings });
  }

  return { catalog: { products, kinds, categories, suggestions, publisherTrust, items }, issues };
}

/**
 * An item's own page, or undefined when it has problems (the item then shows its newest version's
 * page). A page file cannot have the path of a version's file artifact: one address serves both
 * (`apiPaths.file`), and the artifact always wins.
 */
function itemPage(
  item: string,
  entry: CatalogEntry,
  listings: readonly Listing[],
  parse: (schema: typeof pageSchema, entry: CatalogEntry) => Page | undefined,
  report: (source: string, path: readonly PropertyKey[], message: string) => void,
): Page | undefined {
  const page = parse(pageSchema, entry);
  if (!page) return undefined;
  let sound = true;
  if (page.id !== item) {
    report(entry.source, ['id'], `The page belongs to "${page.id}", not "${item}".`);
    sound = false;
  }
  const files = new Set(pageFiles(page));
  for (const listing of listings)
    if (listing.artifact.type === 'file' && files.has(listing.artifact.path)) {
      report(
        entry.source,
        [],
        `"${listing.artifact.path}" is the file of version ${listing.version}; a page cannot use its path.`,
      );
      sound = false;
    }
  return sound ? page : undefined;
}

/** References a listing makes: its item, kind, product, artifact and contents. */
function listingProblems(
  listing: Listing,
  item: string,
  kinds: readonly CatalogKind[],
  products: readonly Product[],
): [readonly PropertyKey[], string][] {
  const problems: [readonly PropertyKey[], string][] = [];
  if (listing.id !== item)
    problems.push([['id'], `The listing belongs to "${listing.id}", not "${item}".`]);
  const kind = kinds.find((entry) => entry.id === listing.kind);
  if (!kind) return [...problems, [['kind'], `Unknown kind "${listing.kind}".`]];
  if (kind.status !== 'approved')
    problems.push([['kind'], `Kind "${kind.id}" is ${kind.status}, not approved.`]);
  if (listing.product.id !== '*' && !products.some((product) => product.id === listing.product.id))
    problems.push([['product', 'id'], `Unknown product "${listing.product.id}".`]);
  if (kind.owner !== 'bitakit' && listing.product.id !== kind.owner)
    problems.push([['product', 'id'], `A "${kind.id}" works only with "${kind.owner}".`]);
  if (listing.artifact.type === 'npm' && kind.installWay !== 'build')
    problems.push([
      ['artifact'],
      kind.installWay === 'create'
        ? `A "${kind.id}" is a whole app in an archive; it cannot be an npm package.`
        : `A "${kind.id}" installs in the app; it cannot be an npm package.`,
    ]);
  if (listing.extensions && listing.kind !== 'bitakit.plugin')
    problems.push([['extensions'], 'Only a plugin package can declare extensions.']);
  if (listing.skills && listing.kind !== 'bitakit.plugin')
    problems.push([['skills'], 'Only a plugin package can ship agent skills.']);
  if (listing.permissions && listing.artifact.type !== 'npm')
    problems.push([
      ['permissions'],
      "Permissions describe a package's code; a file artifact has none.",
    ]);
  if (listing.artifact.type === 'file' && !kind.formats.includes(listing.artifact.format))
    problems.push([
      ['artifact', 'format'],
      `Format "${listing.artifact.format}" is not a "${kind.id}" format.`,
    ]);
  listing.contains.forEach((entry, index) => {
    if (!kind.contains.some((known) => known.id === entry.id))
      problems.push([
        ['contains', index, 'id'],
        `A "${kind.id}" does not list the contents "${entry.id}".`,
      ]);
  });
  return problems;
}
