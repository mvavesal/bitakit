export {
  defineService,
  defineAction,
  defineInstaller,
  definePlugin,
  dialogOf,
  isActionSpec,
  isServiceDefinition,
} from './definitions.js';
export type * from './definitions.js';
export { defineEvents, event, isEventsDefinition } from './events/define.js';
export type { EventsDefinition, EventSpec, EventsOf, CancelableOf } from './events/define.js';
export type * from './events/types.js';
export type { GeneratedName, CheckedName } from './names.js';
export { EventService } from './events/service.js';
export {
  definePermissions,
  defineRoles,
  isPermissionsDefinition,
  isRolesDefinition,
  standardRoles,
  composePermissions,
  composeAccessConfiguration,
  roleProblems,
  AccessConfigurationError,
} from './permissions.js';
export type {
  PermissionMap,
  RoleMap,
  PermissionSpec,
  PermissionsDefinition,
  StandardRole,
  RoleSpec,
  RolesOptions,
  RolesDefinition,
  PermissionResource,
  PermissionCatalog,
  AccessConfiguration,
  PermissionsOf,
  RoleIdsOf,
} from './permissions.js';
export {
  defineSettings,
  setting,
  isSettingsDefinition,
  isSettingSpec,
  parseSetting,
} from './settings/define.js';
export type {
  SettingSpec,
  SettingScope,
  SettingControl,
  SettingOption,
  SettingsDefinition,
  SettingsSectionOptions,
  SettingsSectionContext,
  SettingsMap,
  SettingKey,
  SettingValue,
  SettingsOf,
} from './settings/define.js';
export {
  SettingsStore,
  type SettingState,
  type SaveResult,
  type SettingsIdentity,
  type SettingEntry,
} from './settings/store.js';
export {
  settingsStorage,
  settingsOwner,
  createMemorySettingsStorage,
  createLocalSettingsStorage,
  type SettingsStorage,
  type SettingsContext,
  type StoredSetting,
  type SettingsLoadRequest,
  type KeyValueStore,
} from './settings/storage.js';
export {
  createSettingsAccess,
  type SettingsAccess,
  type SettingHandle,
} from './settings/access.js';
export { validateSync, validate, schemaErrorMessage } from './schema.js';
export { describeFields, readableName, type DescribedField } from './fields.js';
export { defineInterceptor, matchesTarget, isServiceInterceptor } from './interceptors/define.js';
export type * from './interceptors/define.js';
export {
  ConfigService,
  ConfigScope,
  defineConfig,
  isConfigDefinition,
  type ConfigContext,
  type ConfigValues,
  type ConfigDefinition,
  type ConfigSchema,
  type ConfigMap,
  type ConfigPath,
  type ConfigAt,
} from './config-service.js';
export { createStore, isStore, type Store } from './store.js';
export {
  serviceKey,
  defineContract,
  findService,
  getService,
  type ServiceKey,
  type ContractName,
} from './service-key.js';
export type {
  BitaKitApp,
  AppExtensionMap,
  Namespace,
  PublicActionsOf,
  PublicCancelableOf,
  PublicEventsOf,
  PublicServicesOf,
  PublicSettingsOf,
  PublicSlotsOf,
} from './app/types.js';
export { BitaKitServiceError } from './app/service-error.js';
export { resolveBitaKitConfig, type BitaKitOverrides } from './configuration.js';
export {
  BitaKitRuntime,
  createRuntime,
  type DialogState,
  type NormalizedPlugin,
} from './runtime.js';
export { BitaKitStartupError, isBitaKitStartupError } from './startup-error.js';
export {
  OperationError,
  isOperationError,
  type OperationErrorCode,
  type OperationErrorReason,
  type OperationErrorJSON,
  type OperationIssue,
} from './operation-error.js';
export type {
  ServerActionMap,
  ServerServiceMap,
  Remote,
  RemoteConfig,
  RemoteCallOptions,
  OperationFunction,
} from './remote.js';
export type { RuntimeMode, RuntimeOptions } from './runtime-mode.js';
export type {
  Access,
  PermissionRequest,
  RequestContext,
  PublicContext,
  UserContext,
  OrganizationContext,
} from './request-context.js';
export type { Cleanup } from './lifecycle/cleanup.js';
export type {
  LifecyclePhase,
  LifecycleFailure,
  LifecycleEntry,
  LifecycleSnapshot,
  LifecycleState,
} from './lifecycle/state.js';
export {
  RuntimeController,
  createRuntimeController,
  describeStartupFailure,
  failedPluginClosure,
  pluginExposesService,
} from './lifecycle/controller.js';
export type {
  FailurePolicy,
  StartupFailure,
  RuntimeControllerSnapshot,
  RuntimeControllerOptions,
} from './lifecycle/controller.js';
export {
  PluginScope,
  scopeModule,
  scopePlugins,
  scopeModules,
  scopeTranslation,
  scopeLifecycle,
  type ComposedPlugin,
  type ComposedModule,
  type ScopeModule,
  type ScopeTranslation,
} from './scope.js';
export { mergePluginMessages } from './messages.js';
export { resolveContribution, fallbackTitle } from './conventions.js';
export { ConfirmationController, type Confirmation } from './confirmation.js';
export * from './contracts.js';
export { resolveText, createTranslationPlugin } from './translation.js';
export {
  findPluginPage,
  pageLayout,
  validatePluginPages,
  pluginPage,
  pluginSlot,
  pluginProvider,
  pluginSettingsPage,
  pluginLayout,
  layoutSlots,
  layoutFamilies,
  type FoundPluginPage,
  type LayoutSlot,
} from './pages.js';
export { destinationMetadata, type Destination, type DestinationKind } from './destinations.js';
export * from './actions/core.js';
export {
  pluginMetadata,
  pluginDisplayTitle,
  projectPluginMetadata,
  projectPluginMetadataSources,
  packageMetadataSources,
  type PluginMetadataSources,
} from './metadata.js';
export {
  withPluginOrigin,
  pluginOrigin as getPluginOrigin,
  pluginMembership,
  groupPlugins,
} from './inspection/plugin-origin.js';
export type {
  PluginOrigin,
  PluginOriginRecord,
  PackageIdentity,
  PluginBundle,
  PluginMembership,
  PluginGroup,
} from './inspection/plugin-origin.js';
export * from './discovered.js';
export type {
  PresentationTypes,
  PresentationType,
  SlotMap,
  LegacySlotMap,
  SlotName,
} from './presentation.js';
export { defineSlot, isSlotDefinition } from './slots/define.js';
export type * from './slots/define.js';
export type * from './slots/types.js';
export type { ActionSlotPlacement } from './slots/action-placement.js';
export { SlotError } from './slots/runtime.js';
export { selectSingle, candidateNames, type SingleSelection } from './slots/select.js';
export {
  configureAuthPaths,
  resolveAuthReturnTo,
  authSignInHref,
  type AuthPaths,
  type AuthSignInOptions,
} from './auth-navigation.js';

export type {
  PluginUpdateResult,
  PluginChangeResult,
  PluginDependentOptions,
  PluginChangeOptions,
  PluginToggleRequest,
  PluginReplacementRequest,
  PluginChangePreview,
  PluginChangeReason,
} from './lifecycle/reconcile.js';

export {
  createInventory,
  inspectRuntime,
  observeRuntimeInventory,
  inventoryMetadata,
} from './inspection/inventory.js';
export type {
  RuntimeInventory,
  InventoryPlugin,
  InventoryDeclaration,
  InventoryMetadata,
  InventoryKind,
  InventoryLive,
} from './inspection/inventory.js';

export { resolveName, namedRecord, type NameKey, type NamedValue } from './name-resolution.js';
