import semver from 'semver';
import type { z } from 'zod';
import {
  categorySchema,
  productRecordSchema,
  kindDecisionsSchema,
  publisherTrustSchema,
  suggestionsSchema,
  type Category,
  type ProductRecord,
  type PublisherTrust,
  type Suggestions,
} from './curation.js';
import { bitakitKinds, type Kind, type KindStatus } from './kind.js';
import { listingSchema, type Listing } from './listing.js';
import { appSchema, type App } from './app.js';

/** A record as read from somewhere; `source` names it in issues, for example a file path. */
export type CatalogEntry = { source: string; value: unknown };
export type CatalogInput = {
  apps?: readonly CatalogEntry[];
  categories?: CatalogEntry;
  suggestions?: CatalogEntry;
  kindDecisions?: CatalogEntry;
  /** The marketplace's trust in publishers (`publisherTrustSchema`); without it all are community. */
  publisherTrust?: CatalogEntry;
  products?: readonly { id: string; record?: CatalogEntry; listings: readonly CatalogEntry[] }[];
};
export type CatalogIssue = { source: string; path: readonly PropertyKey[]; message: string };
export type CatalogKind = Kind & { owner: string; status: KindStatus };
export type CatalogProduct = { id: string; record: ProductRecord; listings: Listing[] };
export type Catalog = {
  apps: App[];
  kinds: CatalogKind[];
  categories: Category[];
  suggestions: Suggestions;
  publisherTrust: PublisherTrust;
  /** Versions newest first. */
  products: CatalogProduct[];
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

  const apps: App[] = [];
  const appSource = new Map<string, string>();
  for (const entry of input.apps ?? []) {
    const app = parse(appSchema, entry);
    if (!app) continue;
    if (appSource.has(app.id)) report(entry.source, ['id'], `App "${app.id}" is declared twice.`);
    else {
      apps.push(app);
      appSource.set(app.id, entry.source);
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
  for (const app of apps)
    app.kinds.forEach((kind, index) => {
      if (kinds.some((other) => other.id === kind.id))
        return report(
          appSource.get(app.id)!,
          ['kinds', index, 'id'],
          `Kind "${kind.id}" is declared twice.`,
        );
      kinds.push({ ...kind, owner: app.id, status: decisions[kind.id] ?? 'proposed' });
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
      report(input.kindDecisions!.source, [id], `No app declares the kind "${id}".`);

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

  const products: CatalogProduct[] = [];
  for (const product of input.products ?? []) {
    if (products.some((other) => other.id === product.id)) {
      report(product.record?.source ?? product.id, [], `Product "${product.id}" exists twice.`);
      continue;
    }
    const record = product.record
      ? parse(productRecordSchema, product.record)
      : productRecordSchema.parse({});
    if (!record) continue;
    record.categories.forEach((id, index) => {
      if (!category(id))
        report(product.record!.source, ['categories', index], `Unknown category "${id}".`);
      else if (category(id)!.archived)
        report(product.record!.source, ['categories', index], `Category "${id}" is archived.`);
    });
    const listings: Listing[] = [];
    for (const entry of product.listings) {
      const listing = parse(listingSchema, entry);
      if (!listing) continue;
      const problems = listingProblems(listing, product.id, kinds, apps);
      for (const [path, message] of problems) report(entry.source, path, message);
      if (listings.some((other) => other.version === listing.version))
        report(entry.source, ['version'], `Version ${listing.version} exists twice.`);
      else if (!problems.length) listings.push(listing);
    }
    listings.sort((a, b) => semver.rcompare(a.version, b.version));
    products.push({ id: product.id, record, listings });
  }

  return { catalog: { apps, kinds, categories, suggestions, publisherTrust, products }, issues };
}

/** References a listing makes: its product, kind, app, artifact and contents. */
function listingProblems(
  listing: Listing,
  product: string,
  kinds: readonly CatalogKind[],
  apps: readonly App[],
): [readonly PropertyKey[], string][] {
  const problems: [readonly PropertyKey[], string][] = [];
  if (listing.id !== product)
    problems.push([['id'], `The listing belongs to "${listing.id}", not "${product}".`]);
  const kind = kinds.find((entry) => entry.id === listing.kind);
  if (!kind) return [...problems, [['kind'], `Unknown kind "${listing.kind}".`]];
  if (kind.status !== 'approved')
    problems.push([['kind'], `Kind "${kind.id}" is ${kind.status}, not approved.`]);
  if (listing.app.id !== '*' && !apps.some((app) => app.id === listing.app.id))
    problems.push([['app', 'id'], `Unknown app "${listing.app.id}".`]);
  if (kind.owner !== 'bitakit' && listing.app.id !== kind.owner)
    problems.push([['app', 'id'], `A "${kind.id}" works only with "${kind.owner}".`]);
  if (listing.artifact.type === 'npm' && kind.installWay !== 'build')
    problems.push([
      ['artifact'],
      `A "${kind.id}" installs in the app; it cannot be an npm package.`,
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
