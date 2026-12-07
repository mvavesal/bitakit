import { z } from 'zod';
import semver from 'semver';

// Identifier shapes shared by every marketplace record. Product ids are BitaKit bundle ids, which
// follow npm package names, so all ids use npm's lowercase, URL-safe name characters.
const name = /^[a-z0-9][a-z0-9._-]*$/;
const scoped = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;

/** A product: the app's `bitakit.bundle` (its package name when unset), for example `knightcms`. */
export const productId = z
  .string()
  .max(214)
  .regex(scoped, 'Use a BitaKit bundle id, such as "knightcms".');
/** A product an item works with: a product id, or `*` for every BitaKit app. */
export const productRef = z.union([z.literal('*'), productId]);
/** A kind: `<owner product>.<name>`, for example `knightcms.template` or `bitakit.plugin`. */
export const kindId = z
  .string()
  .max(214)
  .regex(/^.+\.[a-z0-9][a-z0-9_-]*$/, 'Use "<product>.<name>", such as "knightcms.template".')
  .refine(
    (id) => productId.safeParse(id.slice(0, id.lastIndexOf('.'))).success,
    'The owner must be a product id.',
  );
/** A file format with its major version, for example `knightcms.template@1`. */
export const formatId = z
  .string()
  .regex(/^[a-z0-9][a-z0-9._-]*@[1-9][0-9]*$/, 'Use "<name>@<major>".');
/** An item, stable across its versions: `<publisher>/<slug>`, for example `acme/employee-onboarding`. */
export const itemId = z
  .string()
  .max(214)
  .regex(/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/, 'Use "<publisher>/<slug>".');
/** A publisher: the part of an item id before the slash, for example `acme`. */
export const publisherId = z
  .string()
  .max(214)
  .regex(name, 'Use lowercase letters, digits, ".", "_" or "-".');
/** A category of the super admin's list, for example `email`. */
export const categoryId = z
  .string()
  .max(64)
  .regex(name, 'Use lowercase letters, digits, ".", "_" or "-".');
/** What a kind says an item can contain, for example `email-templates.emails`. */
export const containsId = z.string().min(1).max(214);

export const version = z
  .string()
  .refine((value) => semver.valid(value) === value, 'Use a semver version.');
export const range = z
  .string()
  .refine((value) => semver.validRange(value) !== null, 'Use a semver range.');

/** A file next to the record: relative, inside its folder, forward slashes. */
export const relativePath = z
  .string()
  .min(1)
  .refine(
    (value) =>
      !value.startsWith('/') &&
      !value.includes('\\') &&
      !value.split('/').some((part) => part === '..' || part === ''),
    'Use a relative path inside the record folder.',
  );

/**
 * A link people open from the marketplace, such as documentation: https only, so a record can never
 * carry a `javascript:` or `data:` address into a page.
 */
export const httpsUrl = z.url({ protocol: /^https$/, error: 'Use an https:// address.' });
