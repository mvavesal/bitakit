# @bitakit/core

## 0.3.14

### Patch Changes

- 079f607: An app with many plugins starts much faster in the browser. Until now every step of the start (a plugin getting ready, an Action registered, a contribution attached) compared names with every registered name and computed every slot and every attachment again, so twice the plugins took about seven times as long: 80 plugins needed 2.7 s of script time before the first screen could load its data. Now a name is looked up directly, the slot registry computes only what a change touched, and the same 80 plugins start in about 25 ms (160 plugins: 23 s before, 0.1 s now). Reading whether a plugin is ready and reading a slot no longer cost more in a larger app. The runtime controller, through which every React app starts, published its snapshot by comparing every plugin with every other one on each lifecycle change; it looks each plugin up directly now and keeps the entry of a plugin that did not change. Taken alone, on top of the changes above, that comparison made a start with 320 plugins take 2.2 s through the controller; it takes 0.1 s now, about two thirds more than the bare runtime. The slot registry stays in step in two rare moments it now handles on purpose: an Action shown under another spelling of its ID leaves its slot the moment the Action loses its name, and a slot that is declared again takes up an attachment that was made while its earlier declaration was being removed.

  `useRuntimeInventory({ live: false })` and `observeRuntimeInventory(runtime, { live: false })` read the declarations alone: `live` stays `null` and the snapshot changes when plugins are added, removed or switched, not on every event of the start. The marketplace's updates provider, which is mounted for the whole app, reads the inventory this way; before, it rebuilt the whole inventory on each of those events. The marketplace gets this with `@bitakit/ui` 0.3.11 or newer; with an older one it reads the full inventory as before.

- a2ee34d: A schema that answers later no longer leaves a rejection without a handler where its answer is needed at once (an Action's presentation and start, a slot's payload). The promise of that first call is dropped because the caller then awaits `validate`; when it rejected, nobody handled it, which ends a Node process that has no listener for it. A `parse` function that returns a promise is now awaited like a Standard Schema that answers later: its promise was taken as the parsed value. This holds for every promise `parse` returns, also one it was given as input and hands on unchanged: an Action's `execute` then receives what the promise resolves to.
- b07d4bc: A setting shows its new value from the moment it is set. Until now `value` changed only after the storage had confirmed the write, so every control bound to a setting felt as slow as the network. `pending` still says that the write is on its way, a failed write returns to the stored value and sets `error`, and newer values wait their turn as before. A value whose write is still on its way is not kept when the person signs out or changes. A control that keeps its own draft, such as a text field that saves when it is left, follows `value` only while `pending` is false, so an entry whose save was refused stays visible for correction: the fields of `@bitakit/app-preferences` do so from 0.3.7, to be taken together with this version.

## 0.3.13

### Patch Changes

- 00ba42b: Without a translation plugin the runtime's translator says it knows no key (`has()` is false), so a screen that asks first shows its own English words. Before, it said yes to every key and Notifications showed keys like `inbox.topics.<id>.label` in an app without translations.

## 0.3.12

### Patch Changes

- f2b7da4: An organization's API keys are now one contract, `organizationKeys` in `@bitakit/core` (`verify`, `get`, `list`,
  `replaceMetadata`), answered by the app's sign-in. Code that checks or lists keys asks it and no longer imports a
  sign-in engine's key code.

## 0.3.11

### Patch Changes

- fc0605a: Who the people of an organization are is now one contract, `organizationPeople` in `@bitakit/core`
  (`members(organizationId, ids?)`), answered by the app's sign-in. `@bitakit/ai` and
  `@bitakit/ai-credits` ask it (`peopleNames`) and no longer read the sign-in's tables `member` and
  `user` by name; where the app's sign-in does not answer yet, the tables are still read for one more
  release. `memberNames` is deprecated.

## 0.3.10

### Patch Changes

- 5296324: `@bitakit/assistant` is new: a chat beside every page (button in `app-bar.end`, a docked panel, a
  full sheet on phones). It answers with the app's own exposed operations as tools and acts as the
  signed-in person: reading operations (`type: 'query'`) run, every other one waits for the person's
  Allow. Plugins offer operations through `assistant.tools`; the app adds or removes them in
  `configOverrides.assistant.tools`. Each person keeps their chats per organization (table
  `AssistantChat`). Model calls go through `@bitakit/ai` (gates, usage, credits). The app adds one
  route: `export const { POST } = assistantHandler(server)` from `@bitakit/assistant/route`.
  `useAssistantScreen(details)` and `useAssistant()` come from `@bitakit/assistant/react`.

  `@bitakit/ui`: new `PromptBox`, `ReplyText` (with `replyBlocks`) and `CodeBlock` in
  `@bitakit/ui/components`. `ConfirmDialog` uses `request.confirm` as the confirming button's words.
  `SidePanel` hides its full-screen toggle on phones when `phoneFull` already fills the screen.

  `@bitakit/core`: `Confirmation` takes an optional `confirm`, the confirming button's words.

  `@bitakit/ai`, `@bitakit/ai-credits`, `@bitakit/inbox`: their reading operations have titles,
  descriptions and `type: 'query'`, and are offered to the assistant when it is installed
  (`ai.usage`, `ai-credits.overview`, `ai-credits.meter`, `inbox.list`, `inbox.unread`).

- 49fcc49: One way to turn a zod object into the fields of a form. `describeFields(schema)` in `@bitakit/core`
  reads each key's kind (text, long text, number, switch, choice), label, description, placeholder,
  choices, default and whether it is secret or optional from the schema and its `.meta()`;
  `readableName(key)` gives a label for a key without one (`webhookSecret` → "Webhook secret",
  `apiKey` → "API key"). `DescribedFields` in `@bitakit/ui/components` draws those fields with the
  shared field parts. Integrations use both: the keys of a service and each action's input fields
  (`registry()` now carries `fields` per action).
- 2443a26: `describeFields`: a field with a default is no longer optional (it always has a value), so forms
  stop showing "(optional)" and an empty choice for it. An optional choice's empty item shows the
  field's placeholder ("Any event") instead of "None" when it has one.

## 0.3.9

### Patch Changes

- 4937e8e: A settings section can be hidden from people who should not see it: `defineSettings(…, { visible })` takes `false` or a function of `{ services }` (type `SettingsSectionContext`) that re-runs when a service store it reads changes, and additional pages in `ui/settings/page.tsx` follow their plugin's rule unless they set their own. App Preferences gives the rule to the section's navigation Action, so the navigation and Quick Search hide it, and the new `useSettingsSections()` reads that Action, so the settings search, the base path and the page at the section's URL (which then reads as unavailable) agree. A rule that throws, or a rule without its Action, hides the section. Like an Action's `visible`, it shapes the UI only; the settings storage and the server still decide who may read or change the values. Until App Preferences has started (the server render, the first frames, a restart), a section whose rule has no answer yet renders nothing at its URL and at the base path instead of reading as unavailable. The settings catalog (`SettingsCatalogSection.visible`) carries the declared rule, and the app skill's settings reference describes `visible`.

## 0.3.8

### Patch Changes

- 6b6e77b: A page's `layout` may be a list of families in order of preference: `['auth', 'app']` renders the page in
  the `auth` family where the app has one (Shell declares it) and in the normal frame elsewhere. A package
  uses it for pages that belong in a family only some apps provide, without asking the app for a setting.
  Startup stops only when no entry exists. `findPluginPage` (and so `useCurrentPage()`) answers the family the
  page renders in; `pageLayout(layout, families)` is the rule on its own, and the types `PageLayout` and
  `FoundPluginPage` describe both sides. A single name works as before.

## 0.3.7

### Patch Changes

- 8187dde: Actions take an optional `badge`: a count or short text after the title, such as unread messages
  or available updates. Like `title` or `enabled` it is a value or a function of
  `{ input, services, config, settings, app }` that re-runs when a store or setting it reads
  changes; it is never translated, and a server Action with `badge` fails like the other
  client-only fields (Core at startup, discovery at generation).

  `useAction`, `useSlot` and `useNavigation` controls carry `badge`. `@bitakit/ui/components` adds
  `ActionBadge` (and `hasActionBadge`), the secondary `Badge` that renders nothing for `undefined`,
  `''` or `0`; `StandardActionMenu`, `ActionSidebarNavigation` and `ActionNavigationMenu` show it
  after the title. `<Action>` with an empty child still renders only the icon and the title. Shell
  shows the badge on navigation entries (at the row's end in the sidebar, beside the title in the
  navigation bar and its phone drawer) and on toolbar Actions. The app skill's Action recipe
  documents the field.

## 0.3.6

### Patch Changes

- 6cf4d4a: Services and server operations know which app they serve: `application` (`{ bundle, version }`)
  in the service context and in `execute`. Discovery writes the app's bundle and package metadata
  into the generated server file as well as the client file.

## 0.3.5

### Patch Changes

- 4de4207: Add the BitaKit package preview card to each package README.

## 0.3.4

### Patch Changes

- 960bed3: `findService(services, contract)` reads a contract that may have no provider: it returns `undefined` when no active plugin provides it (the plugin is absent or switched off) instead of throwing like `getService`. A provider that is declared but not created yet is still an error. Exported from `@bitakit/core` and `@bitakit/core/server`.

## 0.3.3

### Patch Changes

- e4e9440: Server Actions take `type: 'query' | 'mutation'` (default mutation), and `server.operations()` describes each operation's `type` and, where the schema implements Standard JSON Schema (zod 4), its `input` and `output` as JSON Schema (draft 2020-12) – the descriptions transport adapters and OpenAPI documents are built from.
- a8f1ce8: New optional package `@bitakit/orpc`: an oRPC transport over the server's exposed operations – `orpcHandler(server, { prefix, protocol })` for oRPC's RPC protocol or REST, `openapiDocument(server, { prefix })` for the OpenAPI 3.1 document – calling them through `server.call(…, { exposedOnly: true })`. Core exports `originRule`, the Origin check of `fetchHandler`, for such transports.
- 636efcb: Packages ship server halves: `bitakit build` writes `dist/server.js`, `dist/server.d.ts` and `dist/server.json` for a package's `server/` folder (and the browser entry now carries its `installers/`); a package declares it with `bitakit.server`, and an app's generated server file loads it. The app decides which package operations go over HTTP with `server.publish` in `bitakit.config.ts` (`ServerOptions.publish`); installing a package never adds endpoints by itself. The CSS audit skips the server entry.
- d113780: A discovered plugin can install a contribution kind from a file: `installers/<kind>.ts` (browser) or `server/installers/<kind>.ts` (server), default-exporting `defineInstaller<'<kind>'>(…)`. Discovery turns them into the plugin's `installs`; `bitakit add installer <plugin>/<kind> [--server]` writes one.
- ab106bc: The generated server takes its rate limits from `bitakit.config.ts` (`server.rateLimit: { limit?, windowMs? } | false`, checked at generation). Who the client is and a shared store are code: a server service that provides the new `rateLimit` contract (`@bitakit/core/server`) supplies `key` and `store`; options passed to `createServer` win over it. A server now drains a public call that is still waiting in an async rate-limit store before it stops. The app skill and the server docs now describe the built-in rate limit, CORS for trusted origins and the transport packages.
- faa7969: Server guards: CORS for `trustedOrigins` (preflight and response headers, never `*`; `crossOrigin` for other transports), rate limits for exposed `public` operations over HTTP (`createServer(config, { rateLimit })`, 120 a minute per client by default, 429 with `Retry-After`, replaceable store), and `server.system(name, { organizationId, permissions })`, the principal for jobs and webhooks that grants exactly the given permissions and never comes from a request. `OperationError` carries `retryAfter`.
- 70d0d5c: Server services may read `services` in their own factory without writing a return type. `ServerServices` is an interface over a lazily resolved namespace, and discovery writes the key of each one-service file itself (`DiscoveredServiceValue`), so the discovered map no longer waits for the file it describes.

## 0.3.2

### Patch Changes

- 40e8687: A plugin's server half. `@bitakit/core/server` runs the operations in a plugin's `server/actions/` folder: `defineAction` (the same helper, with server types) takes a required `access` (`'public'`, `'user'`, `'organization'` or `{ permission }`), `expose`, `input` and `output`, and `execute` receives the caller's verified, frozen `ctx`. `createServer` compiles every operation once into a stateless kernel; `fetchHandler(server)` serves `POST /api/rpc/<operation id>` with JSON, same-origin checks and a 1 MiB body limit; `requestContext` is the contract the app's authentication provider implements; `OperationError` carries safe error codes and messages to the browser. Client Actions and services receive a typed `remote` for the exposed operations, and an Action's default failure message shows an `OperationError`'s safe message. On the server, settings load per request with `load()` and event listeners receive `ctx`. `@bitakit/core/testing` adds `mountServer` and `identity` and a `remote` option for `mountPlugin`. A client Action with `access`, `expose` or `output` is now a startup error.

## 0.3.1

### Patch Changes

- 95f6c6e: An Action's `confirm` title and description translate like its title: the text as a catalog
  key, then `<id>.confirm.title` and `<id>.confirm.description`, then the literal.
- a29bb47: A `latest` Action run that rejects because a newer run aborted its signal now ends as skipped
  (`cancelled`) instead of failing, so typing into a search no longer shows "signal is aborted"
  messages or leaves unhandled rejections. The same applies to runs aborted when their
  registration is removed.

## 0.3.0

### Minor Changes

- df00bdd: Start the 0.3 release line: roles and permissions as configuration.

  Plugins declare the resources and operations they own in `permissions.ts` (`definePermissions`); the app declares its base roles once in `src/roles.ts` (`defineRoles`, with `standard`, `label`, `description`, `grants` and the `customRoles` option). Discovery collects both, types role grants against the discovered catalog (`PermissionMap`, `RoleMap`) and, like the runtime start, rejects a resource declared twice, grants of unknown resources or operations, a standard role extended twice and roles outside the app. Core only owns this vocabulary; the authorization provider translates it and decides every check. `@bitakit/organizations` gets the provider-independent role contract: backends report the organization's roles (base and custom, with permissions for presentation) and the viewer's permissions; invitations and role changes take role IDs; custom roles and the invitation domain policy are optional backend capabilities, and `normalizeInvitationDomain` is the one domain check that settings screens and providers share. The service offers assignable roles for choices only; the provider enforces every rule on the server.

### Patch Changes

- Updated dependencies [df00bdd]
  - @bitakit/discovery@0.3.0

## 0.2.9

### Patch Changes

- 3917b35: Add the optional UI-free scheduler with task contributions, runtime schedule sources, Croner
  execution and awaited cleanup. Extend integration installers with their owner's execution
  context and export the shared contribution expander. Add exact-first, unambiguous
  case-insensitive identifier resolution without renaming existing declarations or stored keys.
  Service observers expose per-call correlation and duration through async settlement.
- c84b956: Remove bundled package cover artwork and its package metadata and exports.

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

## 0.2.7

### Patch Changes

- 9e26994: Settings can hold lists. `control: 'list'` (inferred for a list default) edits short texts with add and remove; `control: 'checkboxes'` (inferred for a list default with `options`) chooses several of the options. Core validates each chosen value against the options and types it as a list of the option union.
- 9e26994: Service interceptor hooks receive `services`, as Action interceptors do, so an observer can record calls into its own service (for example a logger with `service: '*'`); skip the observer's own service to avoid recursion. A hook's `service` is now typed as `string`: with a glob or alias target it reports the actual service ID.

  Observed service methods keep their own properties. Before, observing the translation service dropped `translate.has`, so every fallback text was looked up as a key and reported as missing.

## 0.2.6

### Patch Changes

- 4ccdd11: Ship a `CLAUDE.md` beside the package's `AGENTS.md`. It only imports `AGENTS.md`, so Claude Code
  reads the same complete guide as other coding agents.

## 0.2.5

### Patch Changes

- b3a686f: Every package ships an `AGENTS.md`: a guide for coding agents that use the package in an app,
  with what it provides, how to extend or replace it, its rules and a minimal example. The app
  development skill points agents to `node_modules/@bitakit/<name>/AGENTS.md`.
- 4e5ef15: A `policy: 'single'` slot is now a replaceable part: several plugins may attach a candidate (the
  same contributor and key twice is still a conflict) and outlets render one. `selectSingle`
  decides: the app's `choose` entry (`BitaKitRuntimeConfig.choose`, from `bitakit.config.ts`), then
  the app's own contribution, then the only candidate; a tie selects none. `candidateNames` gives
  the names a choice accepts. Layout families are single slots `layout.<family>`: `pluginLayout`
  now takes `(module, family, variant, source)` and returns the slot candidate, `layoutSlots`
  declares families, and pages may name any declared family (the error names the files to add).

## 0.2.4

### Patch Changes

- 6c3b51f: Add side-effect-free plugin change previews and host-owned Action bindings through the existing
  runtime planner and ActionList. Enable session plugin controls with dependency confirmation,
  revision guards, protected owners and recovery feedback.

  Use shared standard Card and Item groups with wrapping plugin metadata, standard switches,
  separators and scrollbar clearance. Show all filtered plugins without pagination or full-row
  hover while preserving URL-backed search, tag filters and detail navigation.

## 0.2.3

### Patch Changes

- b2a0893: Adds `assertAuthContract` to `@bitakit/core/testing`: an `auth` provider's tests check the AuthService contract rules and fail with the broken rule.
