import { z } from 'zod';
import {
  containsId,
  formatId,
  itemId,
  kindId,
  productRef,
  range,
  relativePath,
  version,
} from './ids.js';
import { listingPermissionsSchema } from './listing-permissions.js';
import { providesSchema } from './provides.js';
import { pageFields } from './page.js';

const npmName = z
  .string()
  .max(214)
  .regex(/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/, 'Use an npm package name.');

/** Where an item version's content is: a file next to the listing, or a published npm package. */
export const artifactSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('file'),
    path: relativePath,
    format: formatId,
    sha256: z.string().regex(/^[a-f0-9]{64}$/, 'Use the lowercase hex SHA-256 of the file.'),
  }),
  z.strictObject({
    type: z.literal('npm'),
    name: npmName,
    version,
    integrity: z.string().regex(/^sha512-[A-Za-z0-9+/]+=*$/, 'Use the npm sha512 integrity.'),
  }),
]);
export type Artifact = z.output<typeof artifactSchema>;

/**
 * One version of an item (`bitakit.listing@1`). It holds facts and description only and never changes
 * once published. Its page fields (`pageFields`) are the page the version came with; the item's
 * own page record (`pageSchema`), when it has one, is what a marketplace shows instead.
 * Categories, featured and hidden belong to the marketplace's item record.
 */
export const listingSchema = z.strictObject({
  format: z.literal('bitakit.listing@1'),
  id: itemId,
  version,
  /** Follows from the artifact: `bitakit.plugin` for a package, the kind of the file's format otherwise. */
  kind: kindId,
  /** The product and the versions it works with; `*` as id means every BitaKit app. */
  product: z.strictObject({ id: productRef, range: range.default('*') }),
  ...pageFields,
  /**
   * A package's permissions (`adds`, `checks`), as its build records them; only for npm
   * artifacts. The marketplace fills it from the package and refuses one that differs.
   */
  permissions: listingPermissionsSchema.optional(),
  /**
   * What is inside, by the kind's contains ids, with counts. For a package these are the
   * replaceable parts it fills (`pluginParts`), the themes (`themes`) and the agent skills
   * (`skills`) it ships, as its build
   * records them: the marketplace fills the field from the package (`packageContains`) and
   * refuses one that differs.
   */
  contains: z.array(z.strictObject({ id: containsId, count: z.int().positive() })).default([]),
  /** Agent skill descriptions from the verified npm build, for discovery before installation. */
  skills: providesSchema.shape.skills.unwrap().optional(),
  /** Public metadata from the npm build, without executable examples. */
  extensions: providesSchema.shape.extensions,
  /** What must be there first: plugins (by id, optionally a range) and setup steps in words. */
  needs: z
    .strictObject({
      plugins: z
        .array(z.strictObject({ id: z.string().min(1), range: range.optional() }))
        .default([]),
      setup: z.array(z.string().min(1)).default([]),
    })
    .default({ plugins: [], setup: [] }),
  /** Plugins only: the plugins this one adds to (its dependencies and parent). */
  extends: z.array(z.string().min(1)).default([]),
  artifact: artifactSchema,
});
export type Listing = z.output<typeof listingSchema>;
