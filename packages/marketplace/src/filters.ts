// The filter keys of a marketplace list, as typed URL parsers (nuqs). The marketplace's pages, its
// `/v1/items` route and an app's marketplace page read the same keys, so a filtered URL means the
// same everywhere. `nuqs/server` holds the parsers only; it runs on the server and in the browser.
import {
  parseAsArrayOf,
  parseAsString,
  parseAsStringLiteral,
  type inferParserType,
} from 'nuqs/server';
import { installWayIds } from '@bitakit/marketplace-format';

export const scopes = ['all', 'product', 'general'] as const;

/**
 * Search, scope (this product, every BitaKit app, or both) and the type (`installWay`), kind,
 * category and contents facets.
 */
export const filterParsers = {
  q: parseAsString.withDefault(''),
  scope: parseAsStringLiteral(scopes).withDefault('all'),
  installWay: parseAsArrayOf(parseAsStringLiteral(installWayIds)).withDefault([]),
  artifact: parseAsArrayOf(parseAsStringLiteral(['file', 'npm'] as const)).withDefault([]),
  kind: parseAsArrayOf(parseAsString).withDefault([]),
  category: parseAsArrayOf(parseAsString).withDefault([]),
  contains: parseAsArrayOf(parseAsString).withDefault([]),
};
export type FilterValues = inferParserType<typeof filterParsers>;

/** The install filter: installed items (an update included), or only those with an update. */
export const installFilters = ['installed', 'update'] as const;
export type InstallFilter = (typeof installFilters)[number];

/**
 * An app's install filter (`status`: `installed` or `update`); without it every item shows. Only
 * an app's marketplace page reads it: it filters by this organization's install state.
 */
export const statusParser = { status: parseAsStringLiteral(installFilters) };

/** An item page's version; without it the page shows the newest. */
export const versionParser = { version: parseAsString };
