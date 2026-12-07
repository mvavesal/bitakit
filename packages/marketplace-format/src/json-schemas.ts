import { z } from 'zod';
import {
  categorySchema,
  itemRecordSchema,
  kindDecisionsSchema,
  publisherTrustSchema,
  suggestionsSchema,
} from './curation.js';
import { listingSchema } from './listing.js';
import { pageSchema } from './page.js';
import { productSchema } from './product.js';
import { providesSchema } from './provides.js';
import { shotsFileSchema } from './shots.js';

/** JSON Schemas (draft 2020-12) of the file records, for tools outside TypeScript. */
export function jsonSchemas() {
  const schema = (value: z.ZodType) => z.toJSONSchema(value, { io: 'input' });
  return {
    listing: schema(listingSchema),
    page: schema(pageSchema),
    product: schema(productSchema),
    categories: schema(categorySchema.array()),
    itemRecord: schema(itemRecordSchema),
    suggestions: schema(suggestionsSchema),
    kindDecisions: schema(kindDecisionsSchema),
    publisherTrust: schema(publisherTrustSchema),
    /** `marketplace/shots.json`, the scene list of the pictures command. */
    shots: schema(shotsFileSchema),
    /** `dist/plugin.provides.json`, what a package's build says it offers. */
    provides: schema(providesSchema),
  };
}
