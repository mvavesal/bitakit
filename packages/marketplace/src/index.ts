// The BitaKit marketplace format: the records every marketplace part reads (listings, item pages,
// product profiles, kinds, the super admin's curation), the check of a whole catalog, what a marketplace
// shows (views), its public API (`/v1`) and the installer contract an app's plugins implement.
// Headless: no React, no Node APIs, safe in the browser and on the server.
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

export {
  categoryId,
  containsId,
  formatId,
  itemId,
  kindId,
  productId,
  productRef,
  publisherId,
  range,
  relativePath,
  version,
} from './ids.js';
export {
  bitakitKinds,
  kindSchema,
  kindStatus,
  starterFormat,
  type Kind,
  type KindStatus,
} from './kind.js';
export { installWayIds, installWays, starterCommand, type InstallWay } from './install-ways.js';
export {
  addedPermissions,
  installSteps,
  npmInstallCommand,
  productApp,
  type InstallSteps,
  type InstallStepsItem,
} from './install-steps.js';
export {
  starterCheck,
  starterLimits,
  starterRefusal,
  starterSetupFile,
  type StarterEntry,
  type StarterFile,
} from './starter.js';
export { productPluginSchema, productSchema, type Product, type ProductPlugin } from './product.js';
export { artifactSchema, listingSchema, type Artifact, type Listing } from './listing.js';
export {
  listingPage,
  pageFields,
  pageFiles,
  pageSchema,
  type Page,
  type PageContent,
} from './page.js';
export {
  listingPermissionsSchema,
  packagePermissions,
  permissionManifestSchema,
  permissionRecordSchema,
  samePermissions,
  type ListingPermissions,
  type PermissionManifest,
  type PermissionRecord,
} from './listing-permissions.js';
export {
  chooseCommand,
  packageContains,
  pluginParts,
  sameContains,
  slotManifestSchema,
  type ListingContains,
  type SlotManifest,
} from './listing-contains.js';
export {
  categorySchema,
  itemRecordSchema,
  kindDecisionsSchema,
  publisherTrustSchema,
  suggestCategories,
  suggestionsSchema,
  trustLevel,
  type Category,
  type ItemRecord,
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
  type CatalogItem,
  type CatalogKind,
} from './catalog.js';
export {
  findItems,
  itemDetail,
  listingFiles,
  productList,
  type Facet,
  type ItemCard,
  type ItemDetail,
  type RequiredPlugin,
  type ItemFilters,
  type ItemsView,
  type ProductCard,
  type Scope,
} from './catalog-views.js';
export {
  apiPaths,
  defaultMarketplaceUrl,
  CatalogRequestError,
  createCatalogClient,
  type ApiError,
  type CatalogClient,
  type ItemAnswer,
  type ItemQuery,
  type ItemsAnswer,
  type ProductsAnswer,
} from './api.js';
export {
  installedView,
  inventoryPackages,
  withPackageState,
  type InstalledPackage,
} from './installed.js';
export type { InstallFilter } from './filters.js';
export {
  defineMarketplaceInstaller,
  discoverInstallers,
  type InstalledItem,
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
    page: schema(pageSchema),
    product: schema(productSchema),
    categories: schema(categorySchema.array()),
    itemRecord: schema(itemRecordSchema),
    suggestions: schema(suggestionsSchema),
    kindDecisions: schema(kindDecisionsSchema),
    publisherTrust: schema(publisherTrustSchema),
  };
}
