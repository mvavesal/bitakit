import type { PluginMetadata, PluginMetadataSources } from '@bitakit/core';
/** An integration-defined contribution kind: folder inside `contributions/` of each module plus its normalizer. */
export type ContributionKindSpec = {
  /** Kind name used in `contributions`, e.g. "settings.renderers". */
  name: string;
  /** Folder under `contributions/` that identifies the kind, e.g. "renderers". */
  directory: string;
  /** Module exporting the runtime normalizer; imported by the generated file. */
  from: string;
  /** Normalizer export: (files, moduleId) => values. */
  normalize: string;
  /** A provider-owned example for bitakit add. The CLI owns paths and never overwrites files. */
  scaffold?: {
    /** Omit for a companion generated together with another kind. */
    command?: string;
    description: string;
    /** Runtime dependency the consuming package must declare. */
    plugin?: string;
    /** Other kinds this example requires, such as a matching server handler. */
    companions?: readonly string[];
    extension?: 'ts' | 'tsx';
    source: (target: { plugin: string; name: string; title: string }) => string;
  };
  /** Optional package-owned type map populated from discovered files and module IDs. */
  types?: { entry: string; map: string };
  /**
   * Where the kind's files run (default `client`). `server`: files live in
   * `server/contributions/<directory>` and only the server file (`src/bitakit.gen.server.ts`)
   * imports them. `both`: files live in `contributions/<directory>` and both generated files import
   * them, so `from` must be safe in the browser and on the server. A file on the wrong side is a
   * generation error naming the path it belongs at, and so is a server kind's contribution left
   * in the old `<directory>/` folder.
   */
  runtime?: 'client' | 'server' | 'both';
  /**
   * Only with `runtime: 'server'`: the kind ran in the browser before. For one minor version its
   * old places stay client files that keep running there, each with a warning; `bitakit migrate`
   * moves them under `server/contributions/<directory>`.
   */
  movedFrom?: 'client';
};
/** A module in the build, as a generation step sees it. */
export type GenerationModule = {
  /** The module ID: the app's, a plugin folder's or a plugin package's. */
  id: string;
  /** The folder its files lie in: `src/`, the plugin folder, or the folder of a package's entry. */
  directory: string;
  /** The package name, for a plugin package. */
  package?: string;
};
/** What a generation step receives. */
export type GenerationContext = {
  /** The project root. */
  root: string;
  /** Where generated files are written (`src/` by default). A step writes only `bitakit.gen.*` there. */
  directory: string;
  /** The app, every local plugin folder (switched-off ones too) and every selected plugin package. */
  modules: readonly GenerationModule[];
};
/**
 * A generation step of an optional package: the named export `generate` of its discovery entry
 * (`bitakit.discovery` in package.json), beside the default export that lists its contribution
 * kinds. It runs at the end of `generateBitaKit`. A thrown error stops generation, so its message
 * names the file that is wrong.
 */
export type GenerationStep = (
  context: GenerationContext,
) => void | { warnings?: readonly string[] } | Promise<void | { warnings?: readonly string[] }>;
export type DiscoveryConfig = {
  /** Known application bundles and optional display labels; IDs compare in lowercase. */
  bundles?: readonly { id: string; label?: string }[];
  /** Installed opt-in packages are included by default; false disables all, or select by package name. */
  packages?: false | Readonly<Record<string, boolean>>;
  /** Build-included package names offered for lazy host activation, instead of automatic startup. */
  catalog?: readonly string[];
  /** The application module root; `./src` by default. Generated files are written here. */
  directory?: string;
  /** Contribution kinds provided by optional integrations. */
  kinds?: readonly ContributionKindSpec[];
  services?: false | { directory?: string };
  configs?: false | { directory?: string };
  configOverrides?: Record<string, Record<string, unknown>>;
  actions?:
    | false
    | { directory?: string; overrides?: Record<string, { enabled?: boolean; visible?: boolean }> };
  /** App providers under `ui/providers` are included; a legacy `providers/` folder needs `enabled`. */
  providers?: { directory?: string; enabled?: readonly string[] };
  interceptors?: { directory?: string; enabled?: readonly string[] };
  groups?: readonly string[];
  /** Legacy name hints only; declare owned contracts in src/slots with defineSlot. */
  slots?: readonly string[];
  /**
   * The occupant of each `single` slot, by slot ID: a candidate's `<plugin>`, `<plugin>:<key>` or
   * `<key>`, for example `{ 'screen.not-found': 'brand', 'layout.auth': 'split' }`. Without an
   * entry, the app's own contribution wins, then the only candidate; several candidates and no
   * entry render the owner's default.
   */
  choose?: Readonly<Record<string, string>>;
  /** Reject unknown action IDs at compile time (default true). */
  strict?: boolean;
  /** Which provider the generated file wires; detected from package.json by default. */
  framework?: 'next' | 'tanstack' | 'none';
  plugins?: {
    directory?: string;
    /** Plugins outside the plugin directory, by ID: `{ notes: '../src' }`. */
    include?: Record<string, string>;
    autoEnable?: boolean;
    /**
     * Per plugin ID. `enabled: false` switches a plugin off. `pages: false` keeps it on (its services, actions, data,
     * events and slots) but leaves its pages out: for a package whose pages this app does not want, such as an engine
     * whose screens the app draws itself. Hide its links to them with `actions.overrides`.
     */
    overrides?: Record<string, { enabled?: boolean; pages?: false }>;
  };
  /** The server half (`server/` folders, `src/bitakit.gen.server.ts`). */
  server?: {
    /**
     * The URL path the RPC route serves and the client's `remote` calls; `/api/rpc` by default.
     * Generated into the server file's `createServer` call and the client file's `remote`.
     */
    endpoint?: string;
    /**
     * Limits for exposed `public` operations over HTTP: `{ limit?, windowMs? }` (120 calls per
     * 60 000 ms by default, per client and operation) or `false` when a proxy limits instead.
     * Generated into the server file's `createServer` call. Who the client is and a shared store
     * come from a server service that provides `rateLimit` (`@bitakit/core/server`).
     */
    rateLimit?: false | { limit?: number; windowMs?: number };
    /**
     * Package plugins' exposed operations the app serves over HTTP: operation IDs or
     * `<plugin>.*`. Installing a package never adds endpoints by itself.
     */
    publish?: readonly string[];
  };
};
export function defineBitaKit(config: DiscoveryConfig): DiscoveryConfig;

export type GenerateResult = {
  /** Directories of plugins included from outside the project. */
  included: string[];
  /** Installed stylesheet and emitted script directories watched for CSS contract changes. */
  styleDirectories: string[];
  warnings: string[];
  /** The generated TypeScript file. */
  generated: string;
  framework: 'next' | 'tanstack' | 'none';
  /**
   * `src/bitakit.gen.server.ts`, present when an enabled module has server content (server
   * Actions, services, interceptors or server-kind files); otherwise the file is removed.
   */
  server?: string;
};
export function generateBitaKit(
  root: string,
  options?: { quiet?: boolean },
): Promise<GenerateResult>;
export function watchBitaKit(root: string, onError?: (error: unknown) => void): () => void;
export const styleLayers: string;
export const stylePrelude: string;
export function cssImports(
  css: string,
  from: string,
): { value: string; rule: import('postcss').AtRule }[];
export function resolveStylesheet(specifier: string, from: string): string;
export function validatePackageStyles(
  packages: {
    name: string;
    manifestFile: string;
    manifest: { exports?: unknown };
    styles: string[];
    theme: string[];
  }[],
): Promise<string[]>;
export function detectFramework(manifest: {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}): 'next' | 'tanstack' | 'none';
/** Reads `bitakit.config.ts`; `names` lets migration tooling also read the 0.1 `foundation.config.ts`. */
export function loadDiscoveryConfig(
  root: string,
  jiti?: unknown,
  names?: readonly string[],
): Promise<{ config: DiscoveryConfig; file?: string; legacy: boolean }>;

export type DescribedEntry = { path: string; file: string };
/** A module's `server/` folder (the app's `src/server/`), as discovery reads it. */
export type DescribedServer = {
  /** `server/actions/**`: the operations, IDs `<plugin>.<path>` (the app's unprefixed). */
  actions: DescribedEntry[];
  services: DescribedEntry[];
  interceptors: DescribedEntry[];
  /**
   * Files of server and shared contribution kinds, by kind
   * name. Only kinds known to the caller are listed: `describeBitaKit` knows `kinds` of
   * bitakit.config.ts and, unless `packageMetadataOnly`, the kinds packages declare.
   */
  contributions: Record<string, DescribedEntry[]>;
};
/**
 * Non-executing static hints. Computed/imported records remain explicitly unresolved.
 * `inspect` reads further fields of each object-form definition: `fields` maps field names to
 * their TypeScript syntax nodes, `unwrap` follows local variables and `as`/`satisfies`,
 * `literal` returns a string literal's text and `ts` is the TypeScript instance that parsed the
 * nodes; classify them with it, since SyntaxKind numbers differ between TypeScript versions. Its
 * result is merged into the definition. `keys: true` adds `key`, the record path of the
 * definition inside its file (`''` for the file's own definition).
 */
export function describeDefinitions<Extra extends object>(
  entries: DescribedEntry[],
  options: {
    helper: string;
    moduleId?: string;
    properties?: string[];
    keys?: boolean;
    inspect: (
      fields: ReadonlyMap<string, unknown>,
      helpers: {
        unwrap(node: unknown): unknown;
        literal(node: unknown): string | undefined;
        ts: typeof import('typescript');
      },
    ) => Extra;
  },
): Promise<{
  definitions: ({ id: string; file: string; [property: string]: unknown } & Extra)[];
  unresolved: string[];
}>;
export function describeDefinitions(
  entries: DescribedEntry[],
  options: { helper: string; moduleId?: string; properties?: string[]; keys?: boolean },
): Promise<{
  definitions: { id: string; file: string; [property: string]: string }[];
  unresolved: string[];
}>;
export type DescribedModule = {
  id: string;
  directory: string;
  origin?: PluginOriginRecord;
  metadata?: PluginMetadata;
  actions: DescribedEntry[];
  services: DescribedEntry[];
  events: DescribedEntry[];
  /** The module's `settings.ts`, when present. */
  settings: DescribedEntry[];
  /** `ui/settings/page.tsx`, when present. */
  settingsPage?: string;
  /**
   * Layout files: the app's `src/layouts/<family>[/<variant>].tsx` or a plugin's
   * `ui/layouts/...`, each a candidate for the `layout.<family>` slot (variant `default` for a
   * flat file).
   */
  layouts?: { family: string; variant: string; file: string }[];
  pages: DescribedEntry[];
  slots: DescribedEntry[];
  /** Owned contracts under slots/, distinct from ui/slots contributions. */
  slotDefinitions: DescribedEntry[];
  providers: DescribedEntry[];
  configs: DescribedEntry[];
  interceptors: DescribedEntry[];
  /** The server half; every other file under `server/` is the module's own code. */
  contributions?: Record<string, DescribedEntry[]>;
  server: DescribedServer;
};
export type BitaKitDescription = {
  kinds: readonly ContributionKindSpec[];
  root: string;
  bundle?: string;
  knownBundles?: readonly { id: string; label?: string }[];
  packagePlugins?: Readonly<
    Record<
      string,
      {
        name: string;
        /** Lowercase dependency key; may be an npm alias for the canonical package name. */
        dependencyName?: string;
        version?: string;
        pluginId?: string | null;
        selected?: boolean;
        origin: PluginOriginRecord;
      }
    >
  >;
  framework: 'next' | 'tanstack' | 'none';
  pluginsDirectory: string;
  appDirectory: string;
  app: DescribedModule;
  plugins: (DescribedModule & {
    /** Includes the parent: a nested plugin depends on the plugin folder around it. */
    dependencies: readonly string[];
    /** The owning plugin of a nested plugin folder. */
    parent?: string;
    enabled: boolean;
  })[];
  /** All discovered physical plugin copies; packagePlugins.selected identifies build selection. */
  packages: string[];
  /** Included in the build, with activation chosen later by host management. */
  catalogPackages: string[];
  /** Names of installed packages with BitaKit metadata. */
  installedPackages: string[];
  /** Package plugins (outside the catalog) whose server half the generated server file loads. */
  packageServers: string[];
  styles: string[];
  /** Slot names installed layouts render, plus `slots` from bitakit.config.ts. */
  slots: string[];
  slotDeclarations: {
    id: string;
    plugin: string;
    file: string;
    accepts?: string;
    policy?: string;
  }[];
  /**
   * Components installed packages put into slots, from their build sidecars: `ui/slots` files and
   * layout files (candidates for `layout.<family>`, `key` is the variant). Packages built before
   * the sidecar listed them are missing; they attach at runtime only.
   */
  slotContributions: { slot: string; key?: string; plugin: string; file: string }[];
  /**
   * The agent skills selected packages ship: each folder of `skills/` beside the package's entry
   * that holds a `SKILL.md` (`name` is the folder name, `directory` its absolute path).
   */
  packageSkills: {
    name: string;
    directory: string;
    plugin: string;
    pluginId: string | null;
    package: string;
    version: string | null;
  }[];
  unresolvedSlots: string[];
  /** `choose` of bitakit.config.ts: the occupant the app picks for each `single` slot. */
  choose: Readonly<Record<string, string>>;
  warnings: string[];
  /** Subsets classified by their producer, independent of filenames or message wording. */
  metadataWarnings?: string[];
  packageWarnings?: string[];
};
export type PluginOriginRecord = {
  kind: 'local' | 'included' | 'package';
  package: { name: string; version: string | null } | null;
  memberOf: readonly string[] | null;
  pluginId?: string | null;
  metadata?: PluginMetadataSources;
};
/** Package metadata inspection can skip executable discovery hooks and the stylesheet audit. */
export function describeBitaKit(
  root: string,
  options?: { packageMetadataOnly?: boolean; auditPackageStyles?: boolean },
): Promise<BitaKitDescription>;
/**
 * Kinds contribute to `contributions`, `server.contributions` or both according to runtime.
 * `locales` and `themes` are the module's `locales/*.json` and `themes/*.json` files, `skills`
 * its agent skills' `skills/<name>/SKILL.md` files.
 */
export function describeModule(
  directory: string,
  options?: { kinds?: readonly ContributionKindSpec[] },
): Promise<
  Omit<DescribedModule, 'id'> & {
    kinds: readonly ContributionKindSpec[];
    setup?: string;
    locales: string[];
    themes: string[];
    skills: string[];
    /** The module's data model files (`server/models/<name>.zmodel`). */
    models: string[];
    warnings: string[];
  }
>;
/**
 * Reads theme files (`themes/<id>.json`) for Shell's theme catalog: JSON whose `id` and `name`
 * are non-empty strings, each `id` once. Throws naming the file as `shown` gives it.
 */
export function readThemeFiles(
  files: readonly string[],
  options?: { shown?: (file: string) => string; label?: string },
): Promise<{ id: string; name: string; [key: string]: unknown }[]>;

export type MigrationChange = {
  kind: 'rename' | 'move' | 'rewrite' | 'delete' | 'skip';
  from: string;
  to?: string;
  detail?: string;
};
/**
 * Rewrites the 0.2 API spellings in one TypeScript/TSX source on its syntax tree: a BitaKit setup's
 * `{ app }` becomes `{ scope: app }`, `defineAction` placements use `slot`, and
 * `slots.attach(name, contribution)` becomes `slots.attach({ slot: name, ... })`. `unresolved`
 * lists lines of old-form calls that need a manual rewrite.
 */
export function rewriteScopeAndSlots(
  source: string,
  options?: { setupFile?: boolean; tsx?: boolean },
): { code: string; unresolved: number[] };
/** A contribution path's segments; folders and dots mean the same (`a/b.c` → a, b, c). */
export function contributionSegments(relative: string): string[];
/** Renames the public `Foundation*` names to their 0.2 `BitaKit*` names in one source. */
export function rewriteRenamedNames(source: string): string;
/** Rewrites a 0.1 project layout to the current one. `dryRun` only reports the changes. */
export function migrateProject(
  root: string,
  options?: { dryRun?: boolean; navigationSlot?: string },
): Promise<{ changes: MigrationChange[] }>;

export function navigationPlacement(
  source: string,
  target?: string,
): { code: string; changed: number; missing: { line: number; safe: boolean }[] };

/** Predicts the historical ID used by a plugin project build, not an installed package ID. */
export function packagePluginId(name?: string): string;
export function pluginIdentityConflicts(
  records: readonly { id?: string | null; source: string }[],
): string[];

/** Resolve a selected package client entry with browser/import export conditions. */
export function resolvePluginEntry(specifier: string, manifestFile: string): string;
/** Check the existing manifest/sidecar binding without executing the package. */
export function staticPluginId(
  name: string,
  metadata: { id?: unknown },
  sidecar?: unknown,
): string | null;
