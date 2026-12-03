// The BitaKit marketplace format: the records every marketplace part reads (listings, app
// profiles, kinds, the super admin's curation), the check of a whole catalog, what a marketplace
// shows (views), its public API (`/v1`) and the installer contract an app's plugins implement.
// Headless: no React, no Node APIs, safe in the browser and on the server.
import { z } from 'zod';
import {
  categorySchema,
  productRecordSchema,
  kindDecisionsSchema,
  publisherTrustSchema,
  suggestionsSchema,
} from './curation.js';
import { listingSchema } from './listing.js';
import { appSchema } from './app.js';

export {
  categoryId,
  containsId,
  formatId,
  productId,
  kindId,
  appId,
  appRef,
  publisherId,
  range,
  relativePath,
  version,
} from './ids.js';
export { bitakitKinds, kindSchema, kindStatus, type Kind, type KindStatus } from './kind.js';
export { appSchema, type App } from './app.js';
export { artifactSchema, listingSchema, type Artifact, type Listing } from './listing.js';
export {
  categorySchema,
  productRecordSchema,
  kindDecisionsSchema,
  publisherTrustSchema,
  suggestCategories,
  suggestionsSchema,
  trustLevel,
  type Category,
  type ProductRecord,
  type KindDecisions,
  type PublisherTrust,
  type Suggestions,
  type Trust,
} from './curation.js';
export {
  checkCatalog,
  type Catalog,
  type CatalogEntry,
  type CatalogInput,
  type CatalogIssue,
  type CatalogProduct,
  type CatalogKind,
} from './catalog.js';
export {
  findProducts,
  productDetail,
  listingFiles,
  appList,
  type Facet,
  type ProductCard,
  type ProductDetail,
  type ProductFilters,
  type ProductsView,
  type AppCard,
  type Scope,
} from './catalog-views.js';
export {
  apiPaths,
  defaultMarketplaceUrl,
  CatalogRequestError,
  createCatalogClient,
  type ApiError,
  type CatalogClient,
  type ProductAnswer,
  type ProductQuery,
  type ProductsAnswer,
  type AppsAnswer,
} from './api.js';
export {
  defineMarketplaceInstaller,
  discoverInstallers,
  type InstalledProduct,
  type InstallerContext,
  type InstallResult,
  type InstallState,
  type MarketplaceInstaller,
  type MarketplaceInstallerDefinition,
} from './installer.js';

/** JSON Schemas (draft 2020-12) of the file records, for tools outside TypeScript. */
export function jsonSchemas() {
  const schema = (value: z.ZodType) => z.toJSONSchema(value, { io: 'input' });
  return {
    listing: schema(listingSchema),
    app: schema(appSchema),
    categories: schema(categorySchema.array()),
    productRecord: schema(productRecordSchema),
    suggestions: schema(suggestionsSchema),
    kindDecisions: schema(kindDecisionsSchema),
    publisherTrust: schema(publisherTrustSchema),
  };
}
