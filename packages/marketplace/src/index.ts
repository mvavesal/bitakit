// The BitaKit marketplace format: the records every marketplace part reads (listings, product
// profiles, kinds, the super admin's curation) and the check of a whole catalog. Headless: no React,
// no Node APIs, safe in the browser and on the server.
import { z } from 'zod';
import {
  categorySchema,
  itemRecordSchema,
  kindDecisionsSchema,
  suggestionsSchema,
} from './curation.js';
import { listingSchema } from './listing.js';
import { productSchema } from './product.js';

export {
  categoryId,
  containsId,
  formatId,
  itemId,
  kindId,
  productId,
  productRef,
  range,
  relativePath,
  version,
} from './ids.js';
export { bitakitKinds, kindSchema, kindStatus, type Kind, type KindStatus } from './kind.js';
export { productSchema, type Product } from './product.js';
export { artifactSchema, listingSchema, type Artifact, type Listing } from './listing.js';
export {
  categorySchema,
  itemRecordSchema,
  kindDecisionsSchema,
  suggestCategories,
  suggestionsSchema,
  type Category,
  type ItemRecord,
  type KindDecisions,
  type Suggestions,
} from './curation.js';
export {
  checkCatalog,
  type Catalog,
  type CatalogEntry,
  type CatalogInput,
  type CatalogIssue,
  type CatalogItem,
  type CatalogKind,
} from './catalog.js';

/** JSON Schemas (draft 2020-12) of the file records, for tools outside TypeScript. */
export function jsonSchemas() {
  const schema = (value: z.ZodType) => z.toJSONSchema(value, { io: 'input' });
  return {
    listing: schema(listingSchema),
    product: schema(productSchema),
    categories: schema(categorySchema.array()),
    itemRecord: schema(itemRecordSchema),
    suggestions: schema(suggestionsSchema),
    kindDecisions: schema(kindDecisionsSchema),
  };
}
