# @bitakit/quick-search

## 0.3.6

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.
- Updated dependencies [f2b7da4]
- Updated dependencies [2abd503]
  - @bitakit/core@0.3.12
  - @bitakit/app-preferences@0.3.6

## 0.3.5

### Patch Changes

- daf2f1c: The app bar follows its own width instead of the window's. Beside a docked assistant the bar is
  narrower than the screen: it grew to two or three rows (search, sidebar button and AI button on
  lines of their own). Now the bar is a size container (`@container/app-bar`); its three columns
  start at 64rem of its own width, and the quick search trigger turns into its icon square below
  28rem of it (`@max-md/app-bar:…`), as it already did on phones. A docked side panel's title stays
  on its one line and ends in "…" instead of breaking inside a word.
- Updated dependencies [3992c8f]
- Updated dependencies [daf2f1c]
- Updated dependencies [5296324]
- Updated dependencies [2443a26]
- Updated dependencies [cef1c4c]
- Updated dependencies [49fcc49]
- Updated dependencies [2d4a610]
- Updated dependencies [2443a26]
- Updated dependencies [220eb39]
- Updated dependencies [49fcc49]
  - @bitakit/ui@0.3.8
  - @bitakit/core@0.3.10

## 0.3.4

### Patch Changes

- 9e8b6ed: READMEs link to the public handbook and source instead of repository paths, so the links work on npm and the marketplace.
- Updated dependencies [9e8b6ed]
  - @bitakit/app-preferences@0.3.5

## 0.3.3

### Patch Changes

- c6b0819: The package ships `dist/plugin.permissions.json`, so a marketplace shows that it adds no
  permissions and has no server operations.
- Updated dependencies [c6b0819]
  - @bitakit/app-preferences@0.3.4

## 0.3.2

### Patch Changes

- d96ba21: The AppBar trigger is compact on phones. Below `sm` it shows only its Search icon, in the central
  icon Button's square; the title stays its accessible name and the keyboard hint is hidden. From
  `sm` it is unchanged.
- Updated dependencies [8187dde]
- Updated dependencies [4039515]
- Updated dependencies [1314217]
- Updated dependencies [dbc80fe]
- Updated dependencies [d63f96c]
- Updated dependencies [d985347]
  - @bitakit/core@0.3.7
  - @bitakit/ui@0.3.4

## 0.3.1

### Patch Changes

- 4de4207: Add the BitaKit package preview card to each package README.
- Updated dependencies [4de4207]
  - @bitakit/app-preferences@0.3.1
  - @bitakit/core@0.3.5
  - @bitakit/ui@0.3.2

## 0.3.0

### Minor Changes

- df00bdd: Start the 0.3 release line: roles and permissions as configuration.

  Plugins declare the resources and operations they own in `permissions.ts` (`definePermissions`); the app declares its base roles once in `src/roles.ts` (`defineRoles`, with `standard`, `label`, `description`, `grants` and the `customRoles` option). Discovery collects both, types role grants against the discovered catalog (`PermissionMap`, `RoleMap`) and, like the runtime start, rejects a resource declared twice, grants of unknown resources or operations, a standard role extended twice and roles outside the app. Core only owns this vocabulary; the authorization provider translates it and decides every check. `@bitakit/organizations` gets the provider-independent role contract: backends report the organization's roles (base and custom, with permissions for presentation) and the viewer's permissions; invitations and role changes take role IDs; custom roles and the invitation domain policy are optional backend capabilities, and `normalizeInvitationDomain` is the one domain check that settings screens and providers share. The service offers assignable roles for choices only; the provider enforces every rule on the server.

### Patch Changes

- Updated dependencies [df00bdd]
  - @bitakit/app-preferences@0.3.0
  - @bitakit/core@0.3.0
  - @bitakit/ui@0.3.0

## 0.2.9

### Patch Changes

- 32adc9f: Use Reicon CardSearch for Quick Search, Setting4 for App Preferences and Window for Shell plugin metadata.
- c84b956: Remove bundled package cover artwork and its package metadata and exports.
- Updated dependencies [32adc9f]
- Updated dependencies [3917b35]
- Updated dependencies [32adc9f]
- Updated dependencies [c84b956]
  - @bitakit/app-preferences@0.2.11
  - @bitakit/core@0.2.9
  - @bitakit/ui@0.2.10

## 0.2.8

### Patch Changes

- ec6b3c6: Restore application label fallbacks, share canonical display-title precedence across plugin
  consumers, and align first-party descriptions with their published manifests. Preserve metadata
  diagnostics across catalog activation, avoid warnings about generated npm-name fallbacks, and
  report included-folder conflicts using their actual precedence.

  Accept npm dependency aliases in build catalogs while preserving canonical package provenance.
  Generate compatible imports for nested TypeScript source entries. Require Discovery 0.2.5 or
  later for Core testing and the optional package installer. Info reports static ID conflicts,
  runtime plugin IDs and unselected copies distinctly; missing versions remain explicitly unknown.
  Static ID conflicts have their own heading, separate from unavailable live state.

  Nested-copy resolution deliberately loads the code and CSS of the selected physical copy.
  Previously a bare root import could execute a different hoisted version from the one discovery
  had recorded. Inventory record keys identify a physical installation and can change with hoisting;
  package identity and runtime plugin IDs remain separate.

- afeb033: Record plugin provenance and full lowercase package/bundle identity without changing runtime IDs. Share canonical metadata projection with legacy fallbacks, expose passive inventory metadata, and group the Plugins page by declared or derived membership with URL-backed filters and distinct counts.

  Add authoritative static IDs to existing build sidecars, reject contradictory bindings and known activation collisions before new imports, and retain dependency-edge resolution for multiple installed copies. Trusted catalogs preserve multi-plugin loaders and accept optional complete static ID sets. Upgrade Core and Discovery together; new apps require their matching provenance APIs. Runtime package downloads and installation remain separate.

  Preserve the historical first-copy activation policy while retaining all physical copies in
  inspection. Unselected copies and their exclusive dependencies contribute no plugins, hooks,
  styles or slots; Doctor reports them separately. Resolve selected nested client entries with
  browser/import conditions instead of Node's require condition, including import-only exports.
  Accept historical nonempty runtime IDs in static sidecars, including numeric-leading build IDs.
  Retain the npm-name fallback in built metadata.name and existing included-folder metadata
  precedence. Attribute metadata warnings to their actual source files and keep ignored-file
  warnings in their contribution check regardless of filenames.

  Installed package manifest fields take precedence over conflicting in-code descriptive fields;
  legacy names and executable icons remain supported. Such loaded conflicts produce metadata
  warnings. Local and included folder declarations retain their previous precedence.

  Add opt-in runtime artifact installation and recovery without changing build-pinned catalogs.
  Core previews and replaces complete owned cohorts using its existing lifecycle planner. The
  optional Packages server entry reuses npm, esbuild, Rollup and SQLite; the browser entry shares
  actual host namespaces through SystemJS with JS/CSS integrity. Record durable activation intent,
  retain previous artifacts and recover interrupted updates or failed startup/host health checks.
  Data migrations, multi-browser rollout and authorization transports remain host-owned.

- Updated dependencies [ec6b3c6]
- Updated dependencies [afeb033]
  - @bitakit/core@0.2.8
  - @bitakit/ui@0.2.9
  - @bitakit/app-preferences@0.2.10

## 0.2.7

### Patch Changes

- 4ccdd11: Ship a `CLAUDE.md` beside the package's `AGENTS.md`. It only imports `AGENTS.md`, so Claude Code
  reads the same complete guide as other coding agents.
- Updated dependencies [4ccdd11]
  - @bitakit/app-preferences@0.2.7
  - @bitakit/core@0.2.6
  - @bitakit/ui@0.2.7

## 0.2.6

### Patch Changes

- b3a686f: Every package ships an `AGENTS.md`: a guide for coding agents that use the package in an app,
  with what it provides, how to extend or replace it, its rules and a minimal example. The app
  development skill points agents to `node_modules/@bitakit/<name>/AGENTS.md`.
- Updated dependencies [03439c7]
- Updated dependencies [b3a686f]
- Updated dependencies [4e5ef15]
- Updated dependencies [4e5ef15]
  - @bitakit/ui@0.2.6
  - @bitakit/core@0.2.5
  - @bitakit/app-preferences@0.2.6

## 0.2.5

### Patch Changes

- Updated dependencies [10cd9f1]
  - @bitakit/app-preferences@0.2.5

## 0.2.4

### Patch Changes

- ed44370: Link results can carry an `image` (`{ src, alt? }`), shown as a small thumbnail, for example a cover. Results without one show their source's icon instead of the generic link icon.

## 0.2.3

### Patch Changes

- ed9f5b9: Add a Show result source setting, disabled by default, to control the existing muted source
  labels in Quick Search. Reuse App Preferences and the runtime settings store while preserving
  existing ownership, search matching and shortcuts.
- ed9f5b9: Use shared standard Card and Item groups for Quick Search settings, with aligned Outline icons,
  separators and a complete Clear history row. Complete Quick Search plugin metadata and translations,
  and categorize the organization service with its security tag.

  Add an independent, off-by-default setting for displaying recently opened Quick Search results,
  without changing history collection or persistence.

- 15021a2: Add plugin-owned Quick Search sources with concurrent, cancellable results, shared source
  preferences, temporary category filters and identity-scoped recent history. Preserve live
  navigation guards and existing result defaults. Ship a typed extension example and source
  authoring guidance.

  Document minimal, component-owned CSS extension points in the existing agent guidance.
  Keep plugin-specific source guidance with Quick Search; the shipped app-development skill
  directs authors to installed package contracts and local documentation without a search recipe.

  Keep the dialog compact with one temporary category dropdown below its input. Persistent
  source switches stay in Settings with optional source icons and a default Search icon.
  Give the AppBar trigger the central input surface and a Search icon while retaining its
  native button behavior and standard height. Use muted placeholder text and the existing
  keyboard-hint keycap for its platform-aware shortcut.
