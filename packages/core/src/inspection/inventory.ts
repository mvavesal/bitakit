import { projectPluginMetadata } from '../metadata.js';
import type { PluginMetadata } from '../definitions.js';
import type { LifecyclePhase, LifecycleSnapshot } from '../lifecycle/state.js';
import type { BitaKitRuntime } from '../runtime.js';
import { contributionSource } from '../contribution-origin.js';
import {
  pluginOrigin,
  pluginMembership,
  type PluginOrigin,
  type PackageIdentity,
  type PluginMembership,
} from './plugin-origin.js';

export type InventoryKind =
  | 'service'
  | 'action'
  | 'event'
  | 'page'
  | 'setting'
  | 'slot'
  | 'widget'
  | 'provider'
  | 'config'
  | 'interceptor'
  | 'server-action'
  | 'server-service'
  | 'server-interceptor';
export type InventoryDeclaration = Readonly<{
  kind: InventoryKind;
  id: string | null;
  source: string | null;
  resolution: 'resolved' | 'file';
}>;
export type InventoryMetadata = Readonly<
  Pick<
    PluginMetadata,
    | 'name'
    | 'title'
    | 'description'
    | 'version'
    | 'license'
    | 'homepage'
    | 'tags'
    | 'keywords'
    | 'repository'
    | 'coverImage'
  > & { author?: string; support?: string }
>;
export type InventoryPlugin = Readonly<{
  /** Inventory key within this installation; physical package keys may change with hoisting. */
  id: string;
  pluginId: string | null;
  enabled: boolean | null;
  /** Static activation selection, separate from runtime enablement; null means not applicable. */
  selected?: boolean | null;
  source: Readonly<{ kind: 'runtime' | 'file' | 'package'; path: string | null }>;
  metadata: InventoryMetadata;
  dependencies: readonly string[] | null;
  declarations: readonly InventoryDeclaration[] | null;
  /** Additive host evidence; older inventory producers may omit these fields. */
  origin?: PluginOrigin;
  application?: boolean;
  parent?: string | null;
  package?: PackageIdentity | null;
  declaredMembership?: readonly string[] | null;
  membership?: PluginMembership;
  metadataWarnings?: readonly string[];
}>;
export type InventoryLive = Readonly<{
  revision: number;
  phase: LifecyclePhase;
  cleanup: LifecycleSnapshot['cleanup'];
  operation: LifecycleSnapshot['operation'];
  plugins: readonly Readonly<{ id: string; phase: LifecyclePhase; since: number }>[];
  services: readonly Readonly<{
    id: string;
    plugin: string;
    phase: LifecyclePhase;
    since: number;
  }>[];
  actions: readonly Readonly<{
    id: string;
    plugin: string | null;
    enabled: boolean;
    visible: boolean;
    pending: boolean;
  }>[];
  slots: readonly Readonly<{
    id: string;
    plugin: string;
    phase: LifecyclePhase;
    count: number;
    /** Headless inspection cannot observe React outlet instances or contextual rendering. */
    mountedOutlets: null;
    visibleCount: null;
    renderFailures: null;
  }>[];
}>;
export type RuntimeInventory = Readonly<{
  version: 1;
  static: Readonly<{ plugins: readonly InventoryPlugin[] }>;
  /** Optional passive-tooling diagnostics, without executing package code. */
  diagnostics?: Readonly<{ identityConflicts: readonly string[] }>;
  /** Null means there is no running process to inspect, never an empty/healthy runtime. */
  live: InventoryLive | null;
}>;

/** Public declaration metadata only; no icons, functions, defaults, credentials or arbitrary fields. */
export function inventoryMetadata(metadata: PluginMetadata = {}): InventoryMetadata {
  metadata = projectPluginMetadata(metadata).metadata;
  const result: Record<string, unknown> = {};
  for (const key of [
    'name',
    'title',
    'description',
    'version',
    'license',
    'homepage',
    'coverImage',
  ] as const)
    if (typeof metadata[key] === 'string') result[key] = metadata[key];
  const author = typeof metadata.author === 'string' ? metadata.author : metadata.author?.name;
  const support = typeof metadata.bugs === 'string' ? metadata.bugs : metadata.bugs?.url;
  if (author) result.author = author;
  if (support) result.support = support;
  if (metadata.tags) result.tags = Object.freeze([...metadata.tags]);
  if (metadata.keywords) result.keywords = Object.freeze([...metadata.keywords]);
  if (metadata.repository)
    result.repository =
      typeof metadata.repository === 'string'
        ? metadata.repository
        : Object.freeze({ ...metadata.repository });
  return Object.freeze(result);
}

/** Both static tooling and runtime readers produce this versioned, serializable envelope. */
export function createInventory(
  plugins: readonly InventoryPlugin[],
  live: InventoryLive | null = null,
): RuntimeInventory {
  return Object.freeze({
    version: 1,
    static: Object.freeze({ plugins: Object.freeze([...plugins]) }),
    live,
  });
}

/** What the app's plugins declare. It changes only when plugins are added, removed or switched. */
function inspectPlugins(runtime: BitaKitRuntime): readonly InventoryPlugin[] {
  const entry = (kind: InventoryKind, id: string, value?: object): InventoryDeclaration =>
    Object.freeze({
      kind,
      id,
      source: value ? (contributionSource(value) ?? null) : null,
      resolution: 'resolved',
    });
  const configured = new Map<string, NonNullable<BitaKitRuntime['config']['plugins']>[number]>();
  // The first plugin of an ID answers, as a search from the start of the list would.
  for (const plugin of runtime.config.plugins ?? [])
    if (!configured.has(plugin.id)) configured.set(plugin.id, plugin);
  const enabled = new Set(runtime.modules.map((module) => module.id));
  const provenance = (id: string, parent?: string) => {
    const application = id === (runtime.config.appId ?? 'app');
    const source = pluginOrigin(configured.get(id));
    return {
      application,
      origin: source?.kind ?? (application ? ('local' as const) : ('unknown' as const)),
      ...(source?.metadataWarnings?.length ? { metadataWarnings: source.metadataWarnings } : {}),
      parent: parent ?? null,
      package: source?.package ?? null,
      declaredMembership: source?.memberOf ?? null,
      membership: pluginMembership(source, {
        application,
        bundle: runtime.config.bundle,
        knownBundles: runtime.config.knownBundles,
      }),
    };
  };
  return [
    ...runtime.modules.map((module) =>
      Object.freeze({
        id: module.id,
        pluginId: module.id,
        ...provenance(module.id, module.parent),
        enabled: true,
        source: Object.freeze({ kind: 'runtime' as const, path: null }),
        metadata: inventoryMetadata(module.metadata),
        dependencies: Object.freeze([...(module.dependencies ?? [])]),
        declarations: Object.freeze([
          ...module.services.map((value) => entry('service', value.id, value)),
          ...module.actions
            .filter((value) => !value.internal)
            .map((value) => entry('action', value.id, value)),
          ...module.pages.map((value) => entry('page', value.path, value)),
          ...module.slots.map((value) => entry('slot', value.id, value)),
          ...module.views.map((value) => entry('widget', value.slot, value)),
          ...module.providers.map((value) => entry('provider', value.id, value)),
          ...Object.keys(module.events?.events ?? {}).map((name) =>
            entry('event', `${module.id}.${name}`),
          ),
          ...Object.keys(module.settings?.settings ?? {}).map((name) =>
            entry(
              'setting',
              module.id === (runtime.config.appId ?? 'app') ? name : `${module.id}.${name}`,
            ),
          ),
          ...(module.config ? [entry('config', module.id)] : []),
          ...(module.interceptors ?? []).map((value, index) =>
            entry('interceptor', `${module.id}:${index}`, value),
          ),
        ]),
      }),
    ),
    ...(runtime.config.plugins ?? [])
      .filter((plugin) => !enabled.has(plugin.id))
      .map((plugin) =>
        Object.freeze({
          id: plugin.id,
          pluginId: plugin.id,
          ...provenance(plugin.id, plugin.parent),
          enabled: false,
          source: Object.freeze({ kind: 'runtime' as const, path: null }),
          metadata: inventoryMetadata(plugin.metadata),
          dependencies: Object.freeze([...(plugin.dependencies ?? [])]),
          declarations: null,
        }),
      ),
  ];
}

const livePlugins = (lifecycle: LifecycleSnapshot): InventoryLive['plugins'] =>
  Object.freeze(
    lifecycle.plugins.map(({ id, phase, since }) => Object.freeze({ id, phase, since })),
  );
const liveServices = (lifecycle: LifecycleSnapshot): InventoryLive['services'] =>
  Object.freeze(
    lifecycle.services.map(({ id, plugin, phase, since }) =>
      Object.freeze({ id, plugin, phase, since }),
    ),
  );

/** What is running now. `plugins` and `services` may be handed in when their lists are unchanged. */
function inspectLive(
  runtime: BitaKitRuntime,
  lifecycle: LifecycleSnapshot,
  plugins = livePlugins(lifecycle),
  services = liveServices(lifecycle),
): InventoryLive {
  return Object.freeze({
    revision: runtime.getRevision(),
    phase: lifecycle.phase,
    cleanup: lifecycle.cleanup,
    operation: lifecycle.operation,
    plugins,
    services,
    actions: Object.freeze(
      Object.values(runtime.actions.getState().actions)
        .filter((value) => !value.internal)
        .map(({ id, enabled, visible, pending }) =>
          Object.freeze({
            id,
            plugin: runtime.actionOwner(id) ?? null,
            enabled,
            visible,
            pending,
          }),
        ),
    ),
    slots: Object.freeze(
      runtime.modules.flatMap((module) =>
        module.slots.map((slot) => {
          const { id, phase, items } = runtime.slots.get(slot.id);
          return Object.freeze({
            id,
            plugin: module.id,
            phase,
            count: items.length,
            mountedOutlets: null,
            visibleCount: null,
            renderFailures: null,
          });
        }),
      ),
    ),
  });
}

export function inspectRuntime(runtime: BitaKitRuntime): RuntimeInventory {
  return createInventory(inspectPlugins(runtime), inspectLive(runtime, runtime.lifecycle.get()));
}

/**
 * Stable read snapshots for React/external-store consumers; this caches diagnostics, never app values.
 * With `live: false` the reader follows the declarations only: `live` stays `null`, and the
 * snapshot changes when plugins are added, removed or switched, not while the app runs. A reader
 * that needs the running state keeps the default and pays for a new snapshot on every change.
 */
export function observeRuntimeInventory(runtime: BitaKitRuntime, options: { live?: boolean } = {}) {
  const live = options.live !== false;
  let modules: BitaKitRuntime['modules'] | undefined,
    config: BitaKitRuntime['config'] | undefined,
    declared: RuntimeInventory['static'] | undefined;
  /** The declarations are read again only when the plugin list or the configuration is replaced. */
  const declarations = () => {
    if (!declared || modules !== runtime.modules || config !== runtime.config) {
      modules = runtime.modules;
      config = runtime.config;
      declared = Object.freeze({ plugins: Object.freeze(inspectPlugins(runtime)) });
    }
    return declared;
  };
  let previous: unknown[] = [],
    snapshot: RuntimeInventory | undefined,
    lifecycle: LifecycleSnapshot | undefined,
    plugins: InventoryLive['plugins'] | undefined,
    services: InventoryLive['services'] | undefined;
  const get = (): RuntimeInventory => {
    const current = declarations();
    if (!live) {
      if (snapshot?.static !== current)
        snapshot = Object.freeze({ version: 1, static: current, live: null });
      return snapshot;
    }
    const state = runtime.lifecycle.get();
    const inputs = [
      current,
      state,
      runtime.actions.getState(),
      ...runtime.modules.flatMap((module) =>
        module.slots.map((slot) => runtime.slots.get(slot.id)),
      ),
    ];
    if (
      !snapshot ||
      inputs.length !== previous.length ||
      inputs.some((value, index) => value !== previous[index])
    ) {
      // A change of one list leaves the other as it was: its entries are kept, not built again.
      if (!plugins || lifecycle?.plugins !== state.plugins) plugins = livePlugins(state);
      if (!services || lifecycle?.services !== state.services) services = liveServices(state);
      lifecycle = state;
      previous = inputs;
      snapshot = Object.freeze({
        version: 1,
        static: current,
        live: inspectLive(runtime, state, plugins, services),
      });
    }
    return snapshot;
  };
  const subscribe = (listener: () => void) => {
    const off = live
      ? [
          runtime.lifecycle.subscribe(listener),
          runtime.actions.subscribe(listener),
          runtime.events.on('runtime.slot', listener),
        ]
      : // Every change of the plugin list runs as a lifecycle operation.
        [runtime.lifecycle.subscribe(listener)];
    return () => off.forEach((release) => release());
  };
  return { get, subscribe };
}
