// The BitaKit marketplace format, without React and without Node APIs: the records every
// marketplace part reads (listings, item pages, product profiles, kinds, the super admin's
// curation), the install steps, and the page standard with its tools: picture sizes and names,
// the scene list of the pictures command, what a package's build says it offers, the page check,
// the text outlines and the publishing guide. `@bitakit/marketplace` re-exports the format; the
// CLI uses this package directly, and a marketplace's server and its MCP server can.
export {
  categoryId,
  containsId,
  formatId,
  httpsUrl,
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
  copySkillsCommand,
  installSteps,
  npmInstallCommand,
  productApp,
  setupCommand,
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
export {
  reservedSkillNames,
  skillFrontmatterSchema,
  skillLimits,
  skillNameSchema,
  type SkillFrontmatter,
} from './skills.js';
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
  isPluginPart,
  packageContains,
  pluginContents,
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
export { jsonSchemas } from './json-schemas.js';
export * from './standard.js';
export {
  planShots,
  sceneSchema,
  shotStepSchema,
  shotTargetSchema,
  shotsFileSchema,
  shotsSkeleton,
  themeSettingsPath,
  themeSteps,
  type PlannedShot,
  type Scene,
  type ShotStep,
  type ShotTarget,
  type ShotsFile,
} from './shots.js';
export {
  configurationTable,
  fillGeneratedBlocks,
  generatedBlocks,
  packageProvides,
  providesSchema,
  whatYouGetTable,
  type GeneratedBlock,
  type ProvidesRecord,
} from './provides.js';
export { pageSections, readPageText, type PageSectionId, type PageText } from './page-text.js';
export {
  checkItemPage,
  findingCatalog,
  sectionsFor,
  type Finding,
  type FindingLevel,
  type FindingName,
  type PageCheck,
  type PageCheckInput,
} from './check.js';
export { howToOutline, listingSkeleton, pageOutline } from './outline.js';
export {
  checksGuide,
  guideTopicNames,
  guideTopics,
  publishingSkillFiles,
  publishingSkillName,
} from './guide.js';
