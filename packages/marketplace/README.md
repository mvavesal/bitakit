# @bitakit/marketplace

The BitaKit marketplace format: the records every marketplace part reads and one check of a whole
catalog. Headless (zod and semver only), safe in the browser and on the server.

```ts
import { checkCatalog, listingSchema } from '@bitakit/marketplace';

const listing = listingSchema.parse(json); // one item version, bitakit.listing@1
const { catalog, issues } = checkCatalog({
  products,
  kindDecisions,
  categories,
  suggestions,
  items,
});
```

| Record                   | Owner                         | Schema                |
| ------------------------ | ----------------------------- | --------------------- |
| Listing, one per version | Publisher; never changes      | `listingSchema`       |
| Product profile          | The product's repository      | `productSchema`       |
| Kind                     | Declared in a product profile | `kindSchema`          |
| Kind decisions           | Marketplace super admin       | `kindDecisionsSchema` |
| Categories               | Marketplace super admin       | `categorySchema`      |
| Suggestion map           | Marketplace super admin       | `suggestionsSchema`   |
| Item record              | Marketplace (curation)        | `itemRecordSchema`    |

## Source responsibilities

| File              | Owns                                                             |
| ----------------- | ---------------------------------------------------------------- |
| `src/ids.ts`      | Id, version, range and path shapes                               |
| `src/kind.ts`     | Kinds, their status and BitaKit's own kinds                      |
| `src/product.ts`  | Product profiles                                                 |
| `src/listing.ts`  | Listings and artifacts                                           |
| `src/curation.ts` | Categories, item records, suggestions, kind decisions            |
| `src/catalog.ts`  | `checkCatalog`: references between records, the resolved catalog |
| `src/index.ts`    | Public exports and `jsonSchemas()`                               |

See `AGENTS.md` for the rules.
