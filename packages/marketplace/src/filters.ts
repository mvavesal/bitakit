// The filter keys of a marketplace list, as typed URL parsers (nuqs). The marketplace's pages, its
// `/v1/items` route and an app's marketplace page read the same keys, so a filtered URL means the
// same everywhere. `nuqs/server` holds the parsers only; it runs on the server and in the browser.
import {
  parseAsArrayOf,
  parseAsString,
  parseAsStringLiteral,
  type inferParserType,
} from 'nuqs/server';
import { installWayIds } from './install-ways.js';

export const scopes = ['all', 'product', 'general'] as const;

/**
 * Search, scope (this product, every BitaKit app, or both) and the type (`installWay`), kind,
 * category and contents facets.
 */
export const filterParsers = {
  q: parseAsString.withDefault(''),
  scope: parseAsStringLiteral(scopes).withDefault('all'),
  installWay: parseAsArrayOf(parseAsStringLiteral(installWayIds)).withDefault([]),
  kind: parseAsArrayOf(parseAsString).withDefault([]),
  category: parseAsArrayOf(parseAsString).withDefault([]),
  contains: parseAsArrayOf(parseAsString).withDefault([]),
};
export type FilterValues = inferParserType<typeof filterParsers>;

/** An item page's version; without it the page shows the newest. */
export const versionParser = { version: parseAsString };
