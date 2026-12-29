---
name: foundation-development
description: Develop or review BitaKit packages, plugins, example apps and integrations in this repository against the agreed architecture, conventions and verification workflow.
---

# BitaKit development

Goal: a thin host app and self-contained plugins, so developers and AI agents extend an app with
small, local changes. Shared mechanisms (Actions, events, slots, settings) belong in the packages;
a feature should never have to rebuild them. Design test for every change: can a developer or an
agent add this by changing only their own feature folder?
This guide complements the rules in the nearest `AGENTS.md`. It applies to this repository,
not to applications in general. Historical review notes live in `.private/bitakit-enhancement/review-history.md`,
the target API in `.private/bitakit-enhancement/target-api.md` and the sequencing in `.private/bitakit-enhancement/TODO.md`.
These planning files are local-only and may be absent in another checkout.

Private analyses, proposals, working TODOs and review notes belong under `.private/`, which
is ignored by Git. Resume an existing task from its proposal and TODO rather than recreating
its plan. These working documents do not change the implemented API conventions below.
External comparison studies and superseded input proposals belong in a private archive outside
the checkout. Keep active BitaKit plans and verification here; preserve recoverable originals
when removing historical research from the project.

## Read the task first

- Analysis, a future idea or "from next time on" does not mean rebuild now. Execute work that
  is already authorized; do not ask for the same consent twice.
- Distinguish changes, running checks and finished results. Report success only after an
  actual check. Skipped tests are not passed tests; name required credentials.
- Write all documentation, guidance and code comments in English, whatever the conversation
  language. Product translation catalogs stay localized data.
- Before extending an installed plugin, inspect its public contracts/types and package-local
  documentation. Keep plugin-specific APIs, UI behavior and verification guidance with the
  owning package, not in general development skills.

## System email layout

- Choose a shared opening in the plugin's `email.json` for all languages. The email package
  owns the layout and its opt-in centered opening. Keep text and images in the existing locale
  blocks. Check the same renderer with and without images and preserve plain text, the
  standard header for other messages and the host's footer. See `packages/email/AGENTS.md`.
- Gmail on iOS can darken a white label while keeping its button dark. For centered mail,
  preserve the Gmail-only blend layers and the inline text link fallback. Check both with
  simulated inversion and with head styles removed. A browser simulation is not an inbox test.

## Parity rules

These keep the client and the server half one model. Phase 26 (16 November 2026) amended rules
1, 4 and 5 with the accepted decisions D1, D2, D9, D10 and D12; the server half below has the
details.

1. Every headless primitive takes one context object with the same keys everywhere:
   `({ services, config, events, store, settings, ... })`. The server half adds exactly these
   (D9), nothing else: the context keys `ctx` (server Actions, server interceptors and event
   listeners as `(event, { signal, ctx })`; server services take it as a method argument) and
   `remote` (client Actions and services); the server Action fields `access`, `expose` and
   `output`; settings `load()`; `OperationError`; the `requestContext` contract; the runtime's
   server mode; and the stateless kernel. `type` (query/mutation) stays reserved until a
   transport gives it meaning. Any further addition is a new decision.
2. React only under `ui/`, Node only under `server/`. Discovery never bundles `server/` for the
   browser, and `bitakit doctor` checks both directions (see the server half).
3. Shared files are isomorphic by construction: `events.ts`, `settings.ts`, `config.ts`.
4. Services are the unit of logic on both sides and stay in-process. Server Actions are the only
   remotely callable unit (D1): private unless `expose: true`, never a proxy over services.
   Interceptors have one shape.
5. One generator writes the client files (`src/bitakit.gen.tsx`, `bitakit.gen.config.ts`) and the
   server file `src/bitakit.gen.server.ts`, which every `bitakit.gen.*` glob already covers.
6. One error model per phase: a startup error always names the plugin and the file (server
   Actions as `server:<id>`); a server call's error is an `OperationError` (code, safe message),
   a request-error model beside the startup one, never a replacement.

One documented way per concept. A convention that does not fit on the generated AGENTS.md
page (`packages/create-app/src/project-files.mjs`) is too complicated.

## Plugin folder

Most plugins are two or three files. Docs, templates and generated samples start with the
fewest files that work (a page, or a service and an action) and add more only when a
feature needs it; never scaffold every kind. Every entry is optional.

Kinds that hold many entries are a folder, dotted flat files or one record file; all three
spellings declare the same IDs. The other kinds are always one file per plugin.

| Kind                | Per plugin | Spellings                                                  | ID                       |
| ------------------- | ---------- | ---------------------------------------------------------- | ------------------------ |
| `defineAction`      | many       | `actions/add.ts`, `actions.add.ts`, `actions.ts` `{ add }` | `<id>.add`               |
| `defineService`     | many       | `services/list.ts`, `services.list.ts`, `services.ts`      | `services.<id>.list`     |
| `defineConfig`      | many       | `configs/limits.ts`, `configs.limits.ts`, `configs.ts`     | `app.config.<id>.limits` |
| `defineSlot`        | many       | `slots/toolbar.ts`, `slots.toolbar.ts`, `slots.ts`         | `<id>.toolbar` (owned)   |
| `defineInterceptor` | many       | `interceptors/audit.ts`, `interceptors.audit.ts`, record   | plugin-local by default  |
| `defineEvents`      | one        | `events.ts`                                                | `<id>.<name>`            |
| `defineSettings`    | one        | `settings.ts`                                              | `settings.<id>.<name>`   |
| setup               | one        | `setup.ts`, `({ scope, services }) => cleanup?`            |                          |
| manifest            | one        | `plugin.config.ts`: dependencies, metadata, id, entries    |                          |
| translations        | per locale | `locales/<lang>.json` with `{ "<id>": { ... } }`           |                          |
| themes (with Shell) | many       | `themes/<theme>.json` (`id`, `name`, light/dark tokens)    | `plugin:<id>:<theme>`    |
| agent skills        | many       | `skills/<name>/SKILL.md` (+ `references/`), Agent Skills   | `<name>` (global)        |

React files stay under `ui/` (the only place that imports React), with the same rule inside:
`ui/pages/<path>.tsx` (`/<id>/<path>`, `[param]` segments, `export const layout`),
`ui/slots/<slot>.tsx` (`export const order`), `ui/dialogs/<name>.tsx`, `ui/settings/page.tsx`
(replaces the generated settings page) and `ui/providers/<name>.tsx` (`export const requires`).
Layout files live in `src/layouts/<family>[/<variant>].tsx` (app) or `ui/layouts/...` (plugins)
and are candidates of the single slot `layout.<family>`; pages opt in with
`export const layout = '<family>'`.

- The folder name is the plugin ID. In a contribution path a folder and a dot mean the same
  (`contributionSegments` in `entries.mjs`): `actions/team/refresh.ts`, `actions/team.refresh.ts`
  and `actions.team.refresh.ts` are all `<id>.team.refresh`. A record file (`actions.ts`
  exporting `{ add, remove }`) declares one entry per key.
- Two layouts are supported and may be mixed per kind: **folders** (the default; `bitakit add`,
  templates and docs write them) and **flat files** (`actions.add.ts` or one record file per
  kind). Folders group a growing kind and keep diffs per file; flat files keep a small plugin
  visible at a glance. Switching never changes an ID; two spellings of one ID fail generation as
  a duplicate. Follow the layout a plugin already uses; examples show the folder form and
  mention the flat equivalent once.
- The `x.action.ts`-style suffixes and the old root `pages/`, `views/` and `providers/` folders
  are legacy. `bitakit migrate` (the 0.1 upgrade) rewrites them and also moves dotted files into
  folders; do not run it to tidy a plugin that is flat on purpose.
- A nested folder with its own `plugin.config.ts` is a child plugin; discovery sets
  `parent` to the nearest plugin folder around it (`modules.mjs` `parentDirectory`; the manifest
  may name another). Core adds the parent to `dependencies`. Structural changes treat
  descendants as owned: disabling or removing a parent includes them regardless of
  `dependents`, a child alone never stops its parent, enabling a child under a disabled parent is
  blocked, and enabling a parent restores only the descendants its disable switched off
  (`disabledWithParent`). IDs stay globally unique; ownership is not a path prefix.
- Files need a default export; discovery parses, never executes, and warns about skipped
  files. Prefix helpers with `-`. `.d.ts` files are skipped; `server/` belongs to the server
  side only (`server/actions`, `server/services`, `server/interceptors` and
  `server/contributions/<dir>` with the same spellings; every other file there is the module's
  own code and stays silent).
- The app module uses the same folders directly under `src/` with the ID `app` and
  unprefixed IDs; events and configuration use the app module ID as their owner segment
  (`app.<name>` events, `app.config.app.<file>`), because Core names an event's owner by its
  first segment. App-owned routes stay native framework routes; plugin pages render
  through the generated catch-all with `<PluginPage />`.
- `bitakit.config.ts` (`defineBitaKit` from `@bitakit/discovery`) holds host overrides:
  `configOverrides`, `actions.overrides`, `plugins.overrides/include/autoEnable` (an override's
  `pages: false` keeps a plugin on without its pages), `packages`,
  `interceptors.enabled`, `slots`, `strict`, `kinds`, `catalog`. Integration kinds live under
  `contributions/<folder>/` of each module; `settings/`, `providers/` and similar names are
  not reserved at the app root.
- Generated output is `src/bitakit.gen.tsx` (component-only `BitaKitProvider`) and `src/bitakit.gen.config.ts` (`createBitaKitConfig`, type augmentations), `src/bitakit.gen.css` and `src/bitakit.gen.messages.json`, ignored by Git. `src/bitakit.gen.server.ts` (server only) is written while a module has server content and removed otherwise.
  Nothing is aliased, so Turbopack and Webpack behave the same; no `--webpack` flags.
- Plugin packages use the same folders under `src/`, declare `bitakit: { plugin: './plugin' }`
  and build with `bitakit build` (`dist/plugin.js`). A plugin moves between
  `src/plugins/<id>` and a package unchanged. Zero-argument factories; host objects arrive
  through contracts (Phase 5).

## The define helpers

```ts
defineService(({ services, config, events, store, onStart, onStop }) => instance, { requires, provides, exposeAs });
defineAction({ title, enabled, visible, icon, href, input, execute, dialog, confirm, concurrency, success, failure, groups, slots, shortcut, ... });
defineEvents({ changed: event<Payload>(), deleting: event<P>({ cancelable: true }) });
defineSettings({ pageSize: setting({ default: 20, schema?, scope?, label?, control?, options? }) }, { title, category, order, path, visible });
defineInterceptor({ action: 'todos.*', before, after, onError, order, scope }) | defineInterceptor({ service, method, before, after, onError });
defineConfig({ schema?, defaults? });
defineSlot({ accepts: 'actions' | 'component' | 'data', policy: 'list' | 'single' | 'keyed', payload?, schema? });
definePlugin({ id, dependencies, services: { name }, actions: { name }, events, config, slots: { name }, interceptors, setup, ui: { pages, slots, providers } });
// server/actions/<name>.ts: the same defineAction, imported from '@bitakit/core/server'.
defineAction({ access, expose?, input?, output?, requires?, title?, description?, execute({ id, input, ctx, services, config, events, settings, signal }) });
```

- **Services** own behavior and state. `store(initial)` returns `{ get, set, subscribe,
optimistic }`; anything with `subscribe(listener)` is observed by the runtime, which
  re-evaluates function-valued action fields and feeds `useServiceState`. Services never
  notify by hand. `requires` is an optional startup check that also orders creation; a
  missing service fails with a named error either way. `provides` registers a contract
  alias (`defineContract('auth').of<AuthService>()`, the one documented form; the name is
  written once and stays literal), and the instance must satisfy the contract; the literal name
  types `services.<name>` in every host that installs the provider. Core code reads contracts
  through `getService(services, key)`; `ServiceMap` has no hand-written `auth`/`i18n` entries.
  `serviceKey<T, 'name'>('name')` remains the low-level form. A contract name must not sit under an existing
  service name (`auth.client` fails while `auth` is a service; use `better-auth-client`).
  Host objects reach package plugins as services (`provides`), never as factory arguments; a
  Proxy client whose `subscribe` is not an observable must be wrapped (`{ client }`) because
  the runtime observes everything with `subscribe`. Services exist only after mount, so a UI
  provider keeps its tree shape until the runtime is ready. `exposeAs` is deliberate
  flattening only. Async work goes in `onStart` (awaited before `ready`), cleanup in `onStop` (reverse order, awaited). Await `stop()` before replacement; repeated
  calls share completion. Cleanup failures aggregate after other disposers run and block
  remount. A hook or Action must not await its enclosing runtime's stop. Late `onStop`
  registration during awaited startup is allowed until disposal; closed scopes reject `own`.
  Optional service reads use `app.has(name)` (or `name in services` in a factory); missing
  reads always throw, including `auth`/`i18n`. `requires` remains consumer-owned.
- **Actions** have one shape. Presentation fields (`title`, `description`, `tooltip`, `badge`,
  `icon`, `variant`, `href`, `enabled`, `visible`, `checked`, `value`) take a value or a function of
  `{ input, services, config, settings, app }`, evaluated per binding input and on store or
  setting changes. `badge` (a count or short text, never translated, client-only like `tooltip`)
  renders through `ActionBadge` from `@bitakit/ui/components` in the standard menu and navigation
  renderers and Shell's navigation and toolbar, never through the headless `<Action>` default
  content; renderers show nothing for `undefined`, `''` or `0`. Presentation and `confirm` `input` is typed `Input | undefined`: unbound
  snapshots, group items and unmapped slot placements evaluate without input, and they see the
  raw value before validation; only `execute` gets the parsed input. Input-dependent presentation
  must also handle absent input during Action enumeration. Call-site input stays
  optional: toggle/choice bindings, forms and controls supply it at execution. `input` schemas (zod, valibot, Standard Schema) type, validate and
  disable while invalid. `execute({ input, services, config, settings, app, events, signal,
id, get, update })` is sync or async; pending is set only when a promise is returned.
  `href` is navigation, `dialog` opens a component (`{ input, close, services }`), never both
  with `execute`; `dialog: { component, kind, size }` names a host frame, and hosts register
  frames through `BitaKitRuntimeProvider` `dialogs` to decide the appearance. Built in without a
  registered frame: `dialog` (visible header) and `command` (shadcn's CommandDialog: no visible
  header or close button, the content's search field leads, the title stays for assistive
  technology). `confirm`
  routes through the host confirmation; `concurrency` is `exclusive` | `per-input` |
  `latest`. Removed and not to be reintroduced: `resolve`, `watch`, `events`/`onEvent`,
  `setup`, `initialState`, `state`, `dependsOn`, `conventions`, `configPath`,
  `unavailable`, `replaces`, the curried builder, class/factory discovery,
  `defineURLAction`, `defineDialogAction`, `defineFormAction`. Action state lives in a
  service store.
- Function-valued Action text returns the final presentation value; it is not looked up as a
  translation key afterwards. Use the installed `services.i18n.translate(...)` contract when
  a dynamic label needs localization. Keep that label in the Action, not in each UI binding.
- Slot/group renderers pass the resolved control to `Action` or `useAction`; mapped input
  stays on that control. Bindings accept dynamic controls even when every generated Action
  returns `void`. Keep strict checks on literal IDs and known inputs. The independent
  `packages/ui/tests/strict-action-types.tsx` checks the built declarations in that host mode.
- One `strict` switch (`ActionMapOptions { strict: true }`, generated by default) narrows every
  generated name through `GeneratedName<Known>`: Action IDs, events (`on`/`useEvent` also take
  `<plugin>.*` patterns and `*`), slots, settings and React service names. Never add a second
  option or a runtime name registry. Host generation types installed packages through
  `Public{Services,Settings,Slots,Actions,Events,Cancelable}Of`; record-form package Actions are
  typed, explicit-ID arrays are not.
- **Events** are declared once per plugin in `events.ts`; names are `<plugin>.<name>`, only
  the declaring plugin emits them, `on` accepts names, arrays and `prefix.*`. Cancelable
  events make `emit` return `Promise<boolean>`. Delivery is synchronous; errors go to
  `onEventError`. Use a store for state inside a plugin and an event to notify other plugins.
- **Config** is immutable developer input, one file per subtree under `configs/`
  (`configs/actions/<action>.ts` is that action's scope), overridden in `bitakit.config.ts`.
  `config.plugin.get(path, fallback)`, `config.action.get(...)`, `app.config.<plugin>...`.
  Values must be plain serializable data. Native plugin objects, callbacks and QueryClient
  instances belong in the existing optional adapter's client composition, passed to the
  generated provider as additional plugins; never loosen Core's config contract for them.
- **Settings** are user, organization or device values declared once per plugin in
  `settings.ts`; keys are `<plugin>.<name>` (plain names for the app). Every context reads
  and writes them through `settings.<plugin>.<name>.get()/set()/subscribe()`, React through
  `useSetting(key)`. The runtime owns the values (`runtime.settings`), follows the `auth`
  contract for the identity, re-evaluates presentation on changes and persists through the
  `settings.storage` contract (browser storage by default; a server storage is one service
  with `provides: settingsStorage`). Generated pages render every plugin's settings under
  `/settings/<plugin>`; `ui/settings/page.tsx` replaces a plugin's page. Never keep a second
  value store, section registry or renderer registry.
- **Interceptors** target `action` or `service`, never both in one definition. Plugin
  interceptors are plugin-local unless `scope: 'global'`; app interceptors are global
  unless `scope: 'plugin'`. Action `before` returning `false` skips with `intercepted`;
  async gates are awaited. `after`/`onError` only observe; their returns do not replace
  outcomes. Matching Action hooks share one ordered sequence, not plugin-then-global stages.
  Action hooks receive ActionContext plus `services`, `config`, `app`, `translate`, not
  the handler's direct `settings`/`events` fields. Service hooks only observe and are not
  awaited; preserve the original method's return value, promise and error.
- **Feedback** defaults: silent success, one failure toast, `<id>.success`/`<id>.failure`
  catalog keys when present, `success: false` silences. The runtime owns the one failure
  observer; hosts must not toast the same `ActionFailure` again from `onError`.
- **Translation**: `title`/`description`/`tooltip` resolve as key, then `<id>.title` etc.,
  then literal. Never translate action labels separately in buttons, menus or search.

## Slot declarations

- `defineSlot` is a headless declaration. `Plugin.slots` owns contracts; `ui.slots` contributes
  components. `slots/header.actions.ts`, `slots/header/actions.ts`, index collections and
  manual dotted/nested records normalize identically. App-root names are unprefixed even
  with a custom app ID; plugin names are qualified. Explicit IDs are absolute; arrays need IDs.
- `accepts` is `actions`, `component` or `data` (requires `schema`). `payload` describes owner
  context. Use existing zod/Standard Schema support, `SlotPayload` and `SlotData`; do not add
  validators or React types to Core. `policy` defaults to `list`; `single`/`keyed` promise
  conflict errors, never implicit replacement. Pending attachments reserve their IDs/keys too.
- `SlotMap` contains contracts, `LegacySlotMap` contains old manifest/config name hints only.
  Hints never override typed declarations or activate owners. `runtime.modules[].slots` is
  immutable declared inventory, not readiness or proof of a mounted renderer.
- `bitakit add slot-definition` writes `slots/`; `bitakit add slot` still writes `ui/slots/`.
  `bitakit build` generates types and `dist/plugin.slots.json` static hints from source. The
  record also lists `contributions` (`slot`, `key`, `file`): the package's `ui/slots` files and
  its layout files, which the built entry attaches as `pluginLayout` candidates for
  `layout.<family>` (the variant is the `key`), exactly as in a plugin inside an app. Discovery
  returns them for installed packages as `slotContributions` of `describeBitaKit` (`plugin` is
  the runtime ID), which is how `bitakit shell`, `bitakit slots` and doctor see a package's
  candidates without running it. A package built before the list existed shows none there and
  attaches at runtime only. Actions placed through `slots` are not in the list.
  It also ships `permissions.ts` (which must default-export `definePermissions`) and writes
  `dist/plugin.permissions.json` (declared permissions, literal operation `access`,
  `unresolved` files) for the marketplace, which fills and checks a listing's `permissions` from
  it. An app's build reads `declares` of every selected plugin package too (`packages.mjs`,
  `permissions`): those resources join the app's permission catalog as data, so `src/roles.ts`
  may grant them and `PermissionMap` and `bitakit.gen.access.ts` carry them; the same checks
  apply as for a plugin folder (unknown operation, one resource with two owners). A package
  without the record adds nothing at build time, although the running app still composes its
  permissions from the plugin object. Never maintain the sidecars by hand. Doctor never executes contributions; computed/imported
  collections are reported as unresolved, not guessed. Runtime duplicate checks are authoritative.
  `bitakit slots` lists the same set doctor counts, with static `ui/slots` and literal Action
  `slots` contributions; sidecars carry no payload, so package payloads stay `null`.
  Contributions to undeclared IDs are listed in `unknownTargets`, never dropped. Tools that need
  non-literal fields use `describeDefinitions({ inspect })` and classify its nodes with the `ts`
  it passes, never a second ID parser or TypeScript instance.
- Action `slots: ['shell.navigation']` or `[{ slot, input: ({ payload }) => ..., order?, key?, availability? }]`
  adds owned references to the single Action registration (default wait). Groups are logical
  queries, not implicit placement. Unknown targets fail; internal Actions never enter slots.
  Optional integrations can explicitly test `scope.slots.has(name)` in setup before attaching.
  App Preferences projects catalog pages into these slots; compatible host updates rebuild its projection.

- Use runtime-issued `scope.slots.attach({ slot, component | data | actionId, id?, key?, order? },
{ availability: 'require' | 'wait' })`. Default require checks owner readiness; wait accepts
  known definitions only. Both follow subsequent availability. Contributor close immediately
  revokes entries and waiters before awaited cleanup. Never attach by emitting status events.
- `runtime.slots.get/subscribe/watch` retain current immutable snapshots; watch subscribes
  before its initial callback. Reentrant observers invalidate the active refresh before it
  resolves readiness or processes further entries. Scoped observers stop with the contributor. Handles
  expose get/subscribe/watch/ready/dispose; ready is first attachment only. Use the existing
  runtime-owned `runtime.slot` event for notifications, not as a second state store.
- `ui.slots` targeting declared contracts use that same path (default wait); discovery preserves
  id/key/order/availability and source. Data validation uses existing async schemas once, with
  late results revoked on close. Action entries reference existing public Action IDs only.
- Outlet mount/unmount never owns an attachment. `useSlot(name, { payload })` returns
  `{ items, payload, pending, phase, error }`; entries are action/component/data discriminated by `kind`.
  Each outlet validates its own payload with the existing schema API and ignores stale async
  results. Keep nested payload objects stable with React memoization. Action mappers run per
  outlet; absent mapping means undefined input. Bind `item.action` with `Action`, preserving
  contextual input, live presentation and existing guards. `PluginSlot` renders component
  entries with the parsed payload, each memoized on component and payload. An outlet follows only
  the snapshots of the Actions its entries reference (`useStore` with `useShallow`), never the
  whole Action list: component and data slots do not rebuild on Action runs or presentation
  refreshes. Action snapshots stay new on every refresh, because bound controls resolve
  input-dependent presentation from that signal; do not reuse unchanged snapshots without
  another invalidation path. The initial readiness barrier remains; compatible updates
  gate affected owners only. `phase` reports declared-owner status; failed/blocked is not pending.
- `PluginSlot` isolates each component with `react-error-boundary`; custom `useSlot` renderers
  use `SlotErrorBoundary` inside access controls. Optional `errorFallback({ error, retry })`
  customizes recovery. `SlotRenderError` attributes slot/plugin/contribution; local reporting
  uses existing `actionOptions.onError`. Raw causes never enter default UI or Core inventory.
  Reset on explicit retry or changed raw owner/component, never global revision, normalized
  modules or unstable payload objects. Preserve healthy siblings and attachment ownership.
  Payload/binding errors, Suspense, server rendering and later async/handler failures retain
  their own mechanisms. App Preferences bodies name the actual page owner; access revocation
  removes all protected body/extension recovery UI.
- Render slot entries with `item.key`, not the Action ID. One Action can have multiple
  keyed placements in the same outlet with different mapped inputs; keep each placement's
  identity through navigation and menu adapters.
- Shell renders `shell.navigation`, `sidebar.header/footer` (payload `{ collapsed }`) and
  `app-bar.end`. Its `navigationSlot` option replaces `groups`. The organization member menu
  reads `organizations.member.menu` with `{ organizationId, memberId }`; group-only actions do
  not join that menu. Organization toolbars and invitation menus use explicit slots too.
  Existing slot contracts stay immutable; structural owner additions/removals use the plugin API below.
- Shell also renders the Action slot `shell.toolbar` before `shell.header.end` in both layouts.
  For a standard toolbar control, use `defineAction({ ..., slots: ['shell.toolbar'] })`; no
  widget file is required. Shell reuses `Action` and the standard Button, including native links,
  live presentation, mapped placement input and guards. Component header slots remain unchanged.
  In custom widgets, sugar bindings use `ActionButton action` / `ActionLink action` (so `id` stays
  the rendered element's HTML attribute); only the generic `Action` component uses `id`. Both
  sugar bindings accept `onError`, `onExecuted` and `pending`.

## Server half (Phase 26)

A plugin's `server/` folder is its server half: operations (server Actions), server services,
server interceptors and server-only contribution kinds. The user decided on 16 November 2026 to
build it with the blueprint's decisions D1–D14 as recommended; the build spec and the as-built
notes are in `.private/bitakit-enhancement/proposals/phase-26-build-spec.md`.

- **One helper (D12).** `@bitakit/core/server` re-exports the root `defineAction`,
  `defineService` and `defineInterceptor` with server types, plus the shared `define*` helpers.
  Never implement a second helper. Client-only Action fields are type errors and kernel startup
  errors; `access`, `expose` and `output` in a client Action are rejected by the client Action
  adapter and by discovery with the button-vs-operation message.
- **Separate maps (D10).** Client IDs live in `ActionMap`/`ServiceMap`; the server file augments
  only `ServerActionMap` and `ServerServiceMap`. A button and its operation may share an ID
  (`todos.add`); tools print the operation as `server:<id>` (info, doctor, warnings, startup
  errors). Server IDs are unique, also ignoring case. Client interceptors never match server
  Actions. Server contexts type `services` from `ServerServiceMap`, never the client map.
- **Kernel next to the ActionList (D2).** `packages/core/src/server` compiles every operation once
  at boot into a frozen entry (access rule, schemas, interceptor chain, scoped events, config).
  Per call it keeps no shared mutable state: no locks, statuses or pending maps, only in-flight
  tracking so `stop()` drains. The ActionList stays the client executor; never route server
  calls through it. Server mode of the runtime skips ActionList installation, store
  observation, identity sync, the local settings fallback, slot placements and confirm
  interceptors; structural updates throw; an uninstalled contribution kind is not a startup
  error (`contributionsOf` reads it). The client path must behave exactly as before.
- **App identity (decision of 2 December 2026).** Discovery writes `bundle` and the app's
  package metadata into both generated files. `applicationOf(config)` gives every service
  context and every operation's `execute` the same frozen `application: { bundle, version }`.
  It is the only source of "which app is this": never accept it from a request or the browser.
- **Order of a call:** boot (lazy, first access) → lookup (HTTP and `exposedOnly` use the exact
  ID; in-process `as()` also folds case) → access → one input validation → `before`
  interceptors (validated input and `ctx`; a throw or `false` rejects, `false` as FORBIDDEN
  `INTERCEPTED`) → `execute` → `output` schema → `after`/`onError` observers (not awaited).
  Interceptor contexts are frozen. Only a branded `OperationError` passes through; anything else
  is a logged 500 with a reference. Kernel 4xx bodies carry no `requestId`, so unknown and
  private operations answer identical 404s.
- **Access and identity.** `access` is required (`public`, `user`, `organization`,
  `{ permission }` checked against the composed catalog). No `requestContext` provider while a
  non-public operation exists is a startup error. The kernel normalizes and freezes the
  provider's answer, resolves it lazily once per caller and only for non-public operations; `can`
  grants only on `=== true`, a throw denies. Core decides nothing about roles; the provider does.
  The organization header `x-bitakit-organization` (sent by `remote`, overridable per call) makes
  a stale page answer CONFLICT `ORGANIZATION_CHANGED`; an empty value means "none".
- **Settings and events.** Server settings load per request (`load()`, or `load(ctx)` outside an
  operation) through the `settings.storage` provider, never without the owner ID the scope needs
  (the default answers instead), never from process memory; `get/set/subscribe` throw, `device`
  scope throws. Events carry `ctx` to listeners, stay in-process and best effort, and never reach
  the browser.
- **Transport (D13).** `fetchHandler(server, { trustedOrigins, origin, maxBodyBytes })` is the
  built-in JSON handler (the user's approval of custom transport code is D13): `POST
<endpoint>/<id>`, JSON only, exact Origin or trusted origins, `Sec-Fetch-Site`, 1 MiB, `{ data }`
  or `{ error }`, `no-store`. No CORS preflight yet. oRPC/OpenAPI/MCP adapters are follow-ups in
  their own packages, never Core.
- **`remote`.** Built once per client runtime: nested plain frozen functions, never observable;
  only the unconfigured fallback is a guarded Proxy. It resolves only a 2xx `{ data }` (or `{}`),
  rebuilds `OperationError`s and maps everything else by HTTP status. Name segments `then`,
  `catch`, `finally`, `subscribe`, `toJSON`, `valueOf`, `toString`, `constructor` and
  `prototype` are reserved (startup error in the kernel, generation error in discovery, left out
  of `remote`). `defaultFailure` shows an `OperationError`'s `safeMessage` in every environment.
- **Boot and development.** `createServer` never boots at import. With `instance`, live kernels
  are registered process-wide with their `stamp` (a hash of the server file and the server
  sources); in development a new stamp swaps the kernel after the old one drains, in production
  the first kernel wins. A helper imported from outside `server/` does not change the stamp.
- **Discovery.** The server side strips the leading `server` segment and applies the client's
  segment rules; kinds declare `runtime: 'client' | 'server' | 'both'`, and a misplaced file is a
  generation error naming its target path. Static field rules run on both sides. Only local and
  app modules enter the server file (packages have no server halves until a `bitakit.server`
  entry exists); an operation is exposed only when its owner is not a package. A missing
  `@bitakit/core/server` export is a generation error naming `serverCoreVersion`
  (`packages/discovery/src/server-file.mjs`); `mountServer` names `serverDiscoveryVersion`
  (`packages/core/testing/index.mjs`). Raise both with the release that changes the contract.
- **Tooling.** `mountServer(folder, { app, plugins, services, configOverrides, kinds })` and
  `identity(...)` from `@bitakit/core/testing`: the test `requestContext` provider wins over the
  folder's own; `mounted.import()` shares the mounted files' jiti instance; `mountPlugin(folder,
{ remote })` connects a client half to it. Doctor walks the client import graph (generated
  client files, discovered client entries, every `'use client'` file; TanStack route files; not
  `'use server'` modules or code Start strips) and fails on `server/`, `@bitakit/core/server` or
  `bitakit.gen.server`; server code importing React, `@bitakit/ui` or its own `ui/` fails too. It
  warns about a missing route or provider. `bitakit add action|service|interceptor … --server`
  writes the operation, its test, the button and the route (`serverRoute` in `cli/src/routes.mjs`);
  `init` and `create-app` write no route.

## Lifecycle state and hosts

- `runtime.lifecycle.get()/subscribe()/watch()` expose immutable status, including current
  state for `watch`, per-plugin/service readiness and cleanup completion. `runtime.lifecycle`
  on the existing event bus is runtime-owned. Observers cannot veto execution or own state.
- `createRuntimeController(config, { failures: 'fail-fast' | 'isolate' })` owns startup policy
  for headless and React hosts. Isolation blocks dependency closure, awaits the old runtime
  and rebuilds the remaining composition. App failures/cleanup failures are fatal. This is
  not incremental replacement. Keep serial startup and existing service/Action ownership.
- React cleanup cannot await. Keep the previous completion barrier through skipped intermediate
  configurations and StrictMode; never start a replacement while resources are still stopping.
- `mountPlugin` exposes awaitable `stop()` and `Symbol.asyncDispose`; `renderWithBitaKit`
  awaits teardown too. Event recordings include lifecycle events; filter by domain event
  when testing business behavior. Test helpers release partial startup before rejecting.

- Explicit host `runtime.reconcilePlugins(next)` updates immutable already-loaded definitions.
  Keep unchanged references. It preserves unrelated services, restarts the dependency closure
  and composition readers, drains affected Actions and awaits cleanup/start. Same plugin order,
  service identity/requirements and foundational declarations are required; provider/installer/
  interceptor or auth/i18n/storage owners require replacement. Honor all four result statuses;
  never await the update from affected owned work. Initial `ready` is not update completion.
  Failed clean startup allows explicit retry; failed cleanup blocks reuse. No automatic file HMR,
  runtime package installation, affected React local-state retention or rollback is implied.
- Host-only `runtime.plugins.add(definitions)`, `remove(ids, { dependents: 'stop' | 'refuse' })`,
  `disable(id, { dependents })` and `enable(id)` reuse that executor for structural membership.
  Preflight declarations, stop consumers before providers, drain Actions and await cleanup.
  `stop` disables dependents; re-enable providers then consumers explicitly. Removing owned slots
  includes active contributors. Disabled settings/event/slot declarations stay reserved; disabled
  values are retained. Removal releases declarations but never deletes stored settings. Pending
  setting writes block removal, including a recheck after awaited cleanup; a late write leaves
  affected owners blocked until explicit retry. Failed update cohorts preserve recovery of
  disposed composition-reader scopes. Late loads cannot overwrite reinstalled settings. Installed
  definitions live in config.plugins; active modules and lifecycle are the runtime truth.
  App/provider/layout/installer/interceptor/custom-kind/auth/i18n/storage owners remain restart-required.
  No optional captured-service rebinding or rollback. Compatible reconciliation requires every
  installed plugin enabled. Keep mutations outside affected Actions/hooks/disposers.
- Optional `@bitakit/packages` owns catalog loading and host selection orchestration, outside Core.
  `createPackageHost({ runtime, catalog }).reconcile({ scope, packages })` takes already-authorized
  active records, not client claims. No installation persistence/access policy is implemented.
  New selections supersede pending imports; changing scope releases old owned plugins first.
  Lifecycle overlap returns blocked and must be retried after settlement; do not queue behind
  an affected hook. Await a successful scope switch before revealing the new scope's UI.
  Catalog loaders return definitions without side effects. Native module caches/CSS are not
  unloadable; overlapping plugin IDs are rejected. One package version per host build.
  Discovery `catalog` generates literal lazy public-entry imports and static type-only imports
  in the config module, keeps CSS eager and excludes catalog entries from startup. Configured
  host packages remain eager. A new catalog/version needs a deployment. Dynamic mode is an explicit separate option:
  `createPackageHost({ runtime, dynamic: { provider, journal, dataCompatibility: 'unchanged',
health? } })`. It shares Core lifecycle ownership, uses complete static ID preflight, records
  durable intent before switching and restores the previous cohort after startup/health failure.
  `recover()` restores committed active bytes or an interrupted operation's predecessor on a
  fresh runtime. `packages.dispose()` releases the session resources while preserving durable
  selection; an empty reconcile explicitly uninstalls. Failed cleanup/recovery blocks reuse. Core's `plugins.replace(ids, definitions,
options?)` and `preview({ operation: 'replace', ids, plugins })` use the same existing planner,
  validate before teardown and refuse outside dependents/incomplete descendants. Catalog APIs
  remain unchanged; `reconcilePlugins` keeps its narrower compatibility contract.
  Optional `@bitakit/packages/server` uses standard npm installation with scripts disabled,
  esbuild/Rollup artifacts and SQLite compare-and-swap; browser delivery uses the standard
  SystemJS registry with actual host namespaces and SRI for JS/CSS. Keep Node imports in the
  server entry. Core has no fetch/build/persistence code. One coordinator/session per journal
  key; no distributed rollout or arbitrary data rollback. Source/transport authorization stays
  host-owned. Retain artifact bytes and private lock/toolchain evidence; no automatic GC.
  Check peer ranges only for modules actually bundled, using real paths so macOS /var symlinks
  cannot skip compatibility checks. Host-external packages must not impose a second copy's peers.
- `isReady()`/`app.ready`/`useBitaKitReady()` retain completed initial startup through targeted
  updates and become false on shutdown. Owner queries use `isReady(pluginId)` or
  `useBitaKitReady(pluginId)`; service hooks and `app.has` check service plus owner readiness.
  Raw `hasService` is container presence for cleanup. Observe lifecycle for owner transitions.
  Unaffected pages/widgets/providers stay mounted; affected pages use `PluginPage.unavailable`
  when provided, and affected dialogs close. Verify draft/focus retention during slow stop/start,
  failure and retry; a final count assertion alone does not establish UI preservation.
  Gate the existing Action adapter before evaluating dynamic presentation for an unavailable
  owner; direct bindings must be safe even outside an owner-gated page or slot.
- `inspectRuntime` / `observeRuntimeInventory` (Core), `useRuntimeInventory` (UI) and CLI info
  share version 1: static declarations plus nullable live state. Preserve explicit unavailable
  fields and source attribution. Exclude config/settings values/defaults, stores, callbacks,
  components and raw errors. Public metadata is not a secret store. Interactive Devtools APIs
  remain separate. Runtime inventory covers current composition; controller isolation diagnostics
  retain excluded plugin failures. Do not invent installed-but-unmounted instances. A reader of
  the declarations alone passes `{ live: false }` (both readers take it): `live` stays `null` and
  the snapshot changes with the plugin list, not with every lifecycle, Action or slot event. An
  app-wide provider reads it this way; the full reader there builds the whole inventory again on
  every event of the start.
- Start-up cost: whatever runs on a lifecycle, Action or slot event runs hundreds of times while
  an app starts. Look a name up in its Map, Set or record (`resolveKey`, `resolveProperty`,
  `lifecycleEntry`), never by comparing it with every registered name, and compute again only
  what the event can have changed. The tests count that work instead of timing it, so they say
  the same on every machine: the lookups in `packages/core/tests/client-perf.test.mjs`, what the
  slot registry computes in `packages/core/tests/slot-refresh.test.mjs` (a lifecycle that counts
  how often a plugin's phase is read). Hold a new rule of this kind the same way: a time limit
  close to the real time fails on a busy machine without a defect, so the two time limits that
  remain are coarse on purpose. `node packages/core/bench/client-start.mjs` prints the numbers.
  Measure the start through the runtime controller too (`controllerStartTime`): a React app
  starts through it, and it publishes a snapshot of every plugin on each lifecycle change.

## React bindings (`@bitakit/ui`)

- Generated providers memoize discovered configuration rather than retaining the first
  composition in state. Verify Fast Refresh add/update/remove in a full host without manual
  reload; generation-only watcher checks are insufficient. Restart isolated test servers
  after changing Node-loaded generator code. Translate shared organization validation
  messages through the owning UI catalogs; never add a second validator to change wording.

- `useAction(id, input)` returns state plus `props()`, `linkProps()`, `checkedProps()`,
  `valueProps()`, `menuItemProps()`; `<Action id input kind>` merges them into one child
  (empty child → icon + title; render-prop form for full control); `ActionButton` and
  `ActionLink` are sugar on `<Action>`. `useActionGroup(s)` for logical queries; `useSlot` for placed menu/navigation Actions;
  `ActionMenu`, `ActionBoundary`, `PluginSlot`, `PluginPage` (passes `params`).
- `useServiceState(name, selector?, fallback?)` is the one way to read service state;
  `useService(name)` the instance; `useEvent(name, handler)` the bus; `app.has(name)` for
  availability; `useSetting(key)` one setting; `useSettingsCatalog()` every declared
  settings section (their `visible` rule not applied), `useSettingsSections()` from App
  Preferences the ones a settings UI shows; `useNavigation(slotName)` and `useSlot(name, { payload })` the data layouts render;
  `useCurrentPage()` the page and its `layout` name. Readiness is handled inside the hooks.
- One `BitaKitRuntimeProvider` with `config`, `additionalPlugins` (merge by ID, replace only
  when explicit), `controls` (prop-name adapters), `notify`, `services`, `isolateFailures`.
  The generated `BitaKitProvider` passes the discovered config; the framework adapters add
  navigation and query state through `defineFramework({ id, useRouter, QueryState })`, whose
  router contract is `pathname`, `params`, `navigate(href, { replace })` and `Link`
  (`useBitaKitNavigation()` reads it). Pending is passed as a prop, never a swapped label.
- Removed: `ActionBinding`, `ActionCheckbox`, `ActionRadioGroup`, `ActionMenuItem`,
  `ActionGroupBinding`, `ActionMenuView`, `useRegisterAction(s)`, `app.optional.services`.
- Renderers read live snapshots and groups through the bindings; no copied action state,
  no hard-coded lists of action IDs where a group binding fits, no second ActionList.

## Startup, errors and isolation

- `createRuntime(config, { actions, services })`; `runtime.mount()` returns `stop`;
  `runtime.ready` resolves after every `onStart`. Every startup failure is a
  `BitaKitStartupError` with `plugin`, `app`, `source` and the offending identifier in
  the message (duplicate IDs, cycles, missing services with suggestions, duplicate pages,
  invalid hrefs, failed start). Do not throw bare errors from startup paths.
- In development `BitaKitRuntimeProvider` turns off the failed plugin and its dependents, shows
  the startup report and explains a required service of a turned-off plugin on the page.
  Production startup fails fast; `isolateFailures` changes the default. Do not broaden that
  startup boundary to unrelated render errors; slot components use the explicit render boundary above.
- The provider's mount effect mirrors startup on `<html data-bitakit-runtime>`: `starting`, then
  `ready` once `controller.ready` resolves (isolated plugin failures included) or `failed`. In
  Next.js a fail-fast startup error can replace the document with the framework's error page,
  which drops the attribute; `bitakit check-page` therefore records every state it sees and
  reports `failed` from that history. Never render it (hydration stays stable) and never derive
  it from transient controller phases. check-page reads causes from the `[bitakit]` console
  lines; change the three together.
- Setup is synchronous; `setup` and service `create` do not receive the `app` facade before
  mount. `setup({ scope, services })` receives the `PluginScope` (`scope.slots`,
  `scope.actions.getGroup(id).attach/add`, `scope.own`), which tracks cleanup; `app` always means
  the application facade. One field names a slot target everywhere: `slot` in Action placements,
  `ui.slots` and `scope.slots.attach({ slot, … })`.

- The fixed `app-preferences.settings` destination is part of the public `ActionMap` and takes
  no input. A host can configure `appPreferencesPlugin({ slots: [] })` through the generated
  provider's `additionalPlugins` and bind that same Action in existing sidebar/header slots.
  Do not create a duplicate Settings Action or relax strict IDs for this placement.
- When marketing owns `/` and the app starts elsewhere, mount `SettingsRoute` with the app's
  real `backHref` (for example `/dashboard`). The default `/` otherwise loads marketing inside
  an embedded demo. An iframe's own root background and scrollbar theme must match its app,
  independently of the embedding document's color scheme.
- `AppBar` renders the `app-bar.end` slot when mounted inside the BitaKit provider, including
  Quick Search's default trigger. Account for that when adding a secondary host banner; do not
  accidentally duplicate application controls or register another search Action. Provider
  placement changes slot participation even when an AppBar's explicit props stay unchanged.
- Below `lg` the `AppBar` is one wrapping flex row: the start keeps its controls' width and the
  end moves to its own line. Never give the end an `auto` grid column beside a `minmax(0,1fr)`
  start: once the end is wider than the row, the start gets no width and the end paints over
  the menu button and brand. A start part that should shrink (the navbar links) sets
  `w-0 flex-1`, or its min-content counts toward the start. Scroll on the Radix
  `NavigationMenu` root, not its list: Radix wraps the list in a div that keeps its full width.
  Check 375 px with the widest real header (organization switcher, search, account menu).
- Standard trigger wrappers using `asChild` overwrite a Button's `data-slot` with their own
  marker (`dropdown-menu-trigger`, `sheet-trigger`). The central control finish in
  `theme.css` therefore matches `data-slot="button"` or the Button's `group/button` class, so
  a trigger Button keeps its border, gradient and inset/drop shadows. Keep both selectors
  when changing the finish; do not restore `data-slot` on a trigger or imitate the effects
  with local per-button CSS.

## Package boundaries

- `@bitakit/core` is headless: no React, no router, no vendor imports; presentation values
  are opaque. `@bitakit/ui` holds generic bindings and the optional `./components` entry
  with standard shadcn/Radix Vega primitives that inherit host theme tokens; no Shell,
  Settings or app behavior there. Framework routing and nuqs adapters live only in
  `@bitakit/next` and `@bitakit/tanstack`. Discovery is Node-only and lives in
  `@bitakit/discovery`, which carries `typescript` and `jiti` so Core does not;
  `@bitakit/core/discovery` is a one-release re-export (optional peer). Internal code imports
  `@bitakit/discovery` directly. `@bitakit/core/server` is Core's server entry: no React, no
  `jiti`, no discovery and no new runtime dependency; it reuses Core modules by relative import so
  module-level WeakMaps stay shared.
- Optional packages are ordinary plugins (Better Auth, next-intl, organizations, email,
  nodemailer, Shell, App Preferences, Quick Search, devtools). No second integration
  lifecycle, registry, provider bootstrap, session store or preference store. Contracts via
  `defineContract`/`provides`/`requires`; optional services are not declared as installed by
  global types alone.
- `@bitakit/marketplace` holds what the marketplace's parts share: the format (listings, product
  profiles, kinds, the super admin's curation, `checkCatalog`, headless and file-agnostic), the
  read-only `/v1` API (`apiPaths`, `createCatalogClient`), the shared UI (`./ui`) and the in-app
  plugin `marketplace` (pages under `/marketplace`, `marketplace.open` placed by the host,
  `marketplace.browse`, the `catalog.url` and `catalog.packages` config). The app's product is
  `application.bundle`. A kind's `installWay` is the item type people see (`installWays`: `build`
  a Package that needs installation, `in-app` an Instant item that installs at run time); it
  stays a property of the kind, never a field of its own. Install is every item's one primary
  action (a split button: `ButtonGroup` from `@bitakit/ui/components`), with downloads and npm
  links in its menu; never add a second primary button to the item page.
  Installs and uninstalls run through the operations once `server.publish` lists them
  (browse-only otherwise) and through `marketplace.installers` contributions of the plugin that
  owns a kind (`defineMarketplaceInstaller`; `uninstall` is optional). The app's packages are
  recognized where the app runs, from the runtime inventory (`inventoryPackages`,
  `withPackageState`); never ask the server for them or keep a second installed list. Services
  cannot read the inventory, so the plugin's provider `marketplace.updates` hands the packages to
  `marketplace.browse.checkUpdates`, whose store (`state.updates.count`) is the badge of
  `marketplace.open`; `catalog.updates: false` turns it off. The marketplace app (its catalog, publishing and administration)
  lives in a separate private repository; none of its code belongs in this public repository. A
  product's own formats stay with the product; never parse them in the marketplace package, and
  never put categories or curation into a listing.
- `bitakit publish` (`packages/cli/src/publish.mjs`, `publish-listing.mjs`,
  `marketplace-client.mjs`) is a client of a marketplace site's publishing operations
  (`publish.overview`, `publish.uploads.start` and `finish`, `publish.submit` under `/api/rpc`,
  with a publisher key as Bearer token) and a producer of `bitakit.listing@1`. The CLI must not
  depend on `@bitakit/marketplace`: that package needs `@bitakit/ui` and React as peers, which a
  CLI install may never pull in. The rules both sides share are in `@bitakit/marketplace-format`
  (no React, no Node APIs), which the CLI does depend on. The CLI writes the listing from the
  package (`completeListing`, `readMarketplaceFolder`); the marketplace judges it with
  `listingSchema`, and `packages/marketplace/tests/publish-listing.test.mjs` proves here that
  what the CLI writes passes that schema. Change the folder conventions and the
  derivation table together with the places that list them: the CLI README and guide, `cli.mdx`
  and create-app's plugin README template. The key is
  `BITAKIT_MARKETPLACE_TOKEN` when set, else the one `bitakit login` stored
  (`marketplace-keys.mjs`: the user's config folder through `env-paths`, mode 0600, one key per
  marketplace address and publisher; the item id's publisher picks among several). A key is sent
  only to the marketplace's operations, never to an upload address, and never printed or put in
  a result object. `--dry-run` never calls the marketplace.
- `@bitakit/marketplace-format` (`packages/marketplace-format`) is the one home of what a
  marketplace page must be: the listing and page formats (moved from `@bitakit/marketplace`,
  which re-exports them unchanged), the page standard (`standard.ts`: `pageStandardVersion`,
  the picture sizes, the set each sort of item needs, the fixed `pictureClock`), the scene list
  (`shots.ts`: `shotsFileSchema`, `planShots`, the file names), the provides record
  (`provides.ts`: `providesSchema`, and `fillGeneratedBlocks`, which rewrites only the tables
  between the `BEGIN:bitakit-…` markers), the page text reading and outlines (`page-text.ts`,
  `outline.ts`), the check (`check.ts`:
  `checkItemPage`, pure, and `findingCatalog`, the only list of finding names, levels and fixes)
  and the guide texts (`skill/**`, embedded into `dist` by `scripts/embed-guide.mjs`;
  `skill/references/checks.md` is generated from the catalog). Add or change a rule there and
  nowhere else: the CLI, a marketplace's website and its MCP server all call the same functions.
  A new finding is one catalog entry plus the code that raises it; never a second list in the
  CLI or a text. The package has no React, no Node API and no browser; whatever needs a file
  system or a browser stays in the CLI and hands plain facts to `checkItemPage`.
- The page commands are thin callers of that package. `bitakit marketplace init`
  (`marketplace-init.mjs`) writes the skeleton and never overwrites a person's text;
  `bitakit marketplace shots` (`marketplace-shots.mjs`) starts the project's own dev server
  with the framework's binary, opens the project's own Playwright (`loadChromium`) with the
  fixed context of the standard and writes `marketplace/screenshots/NN-<scene>-<size>[-dark].png`;
  a picture with a problem is not written and an earlier file of its name stays, and a full
  run removes only its own stale files; `bitakit marketplace check` (`marketplace-check.mjs`)
  gathers the folder's facts (picture sizes through `image-size`, the build's records through
  `plugin-provides.mjs`) and prints `checkItemPage`'s findings; `bitakit publish --dry-run`
  carries the same result as `check`. `bitakit build` writes `dist/plugin.provides.json`
  (`providesSchema`). A finding never blocks a draft; the commands only report.
  The second agent skill, `bitakit-plugin-publishing`, is installed from the format package's
  guide texts by `writePublishingSkills` (`agent-skill.mjs`) and `.mcp.json` by `writeMcpConfig`
  (`mcp-config.mjs`, which adds members with `jsonc-parser` and never writes a key); `create-app
--plugin` calls both and `initMarketplacePage`. `scripts/verify-generated.mjs` walks the whole
  path for both frameworks (`scripts/fixtures/generated-marketplace-page.mjs`). Change a
  command, a file name or a size together with the texts that state it: the guide texts, the
  CLI README and guide, `cli.mdx` and the create-app README and guide.
- An item has one page beside its sealed versions (`bitakit.page@1`, `pageSchema`,
  `packages/marketplace-format/src/page.ts`; a listing spreads the same `pageFields`, and the views
  show `item.page ?? listing`). The CLI's half is `publish-page.mjs` and `marketplace-pull.mjs`:
  before a hand-in it asks `publish.pages.state` (`undefined` from a marketplace without item
  pages, which then gets the version as before), and `pagePlan` decides: a new version carries
  `page: { mode: 'folder', digest }` or `{ mode: 'keep' }` in `publish.uploads.start`; a
  published version hands in only the page (`publish.pages.start`, `finish`, `submit`); a page
  edited on the website while the folder's changed too is never decided by the command
  (`--page folder|site`, a question in a terminal, an issue elsewhere). The digest is the CLI's
  own mark of a page's content (texts and file bytes in order, not paths); the site stores and
  returns it and reads no meaning into it. `bitakit marketplace pull` reads `publish.items.get`
  and the public file route, writes the folder by its conventions, removes role files only
  with consent, and calls `publish.pages.synced` only when the folder then says the same page.
  `packages/marketplace/tests/publish-listing.test.mjs` proves that the CLI's page is the
  format's `listingPage`.
- A starter (decision D22, proposed) is a complete app as one item: install way `create`, kind
  `bitakit.starter`, a file artifact in `starterFormat` (`bitakit.starter@1`, a gzipped tar of
  the app's files). Three places read such an archive and all apply the same rules:
  `packages/marketplace-format/src/starter.ts` (`starterCheck`, no Node APIs; a marketplace site
  calls it for every archive handed in), `packages/cli/src/starter-archive.mjs` (packing from
  Git's file list, `readStarter`, `unpackStarter`; it applies `starterCheck` and re-exports the
  rules, it has no copy of them) and `packages/create-app/src/starter.mjs`, which uses the
  CLI's functions. Packing never includes environment files
  but `.env.example`, `node_modules`, `.git`, build output, links or `marketplace/`; unpacking
  refuses an archive that holds one and never writes outside the target. `bitakit publish`
  hands an app in as a starter only with `--starter`, a `"kind": "bitakit.starter"` in
  `marketplace/listing.json` or a yes in a terminal (`publish-starter.mjs`); `create-app
--starter` shows the publisher and trust first and asks before a community starter, since
  installing runs code. Lists hold starters only for `starters: true`, which only a
  marketplace's own pages send, so an in-app marketplace and a client released before starters
  list none. A product profile cannot declare a `create` kind. The folder conventions and
  option tables are listed in the CLI and create-app READMEs and guides, `cli.mdx` and the
  app-development skill's `references/create-app.md`: change them together.
- `create-app --with <items>` is the one option that adds marketplace items to a new app; never
  add an option per kind (`--look`, `--skill`, `--theme`). An option says how one run behaves;
  what an item does follows from its own listing. `packages/create-app/src/items.mjs` is the
  one reader for every item an option names (`parseItem`, `readItem`): `--starter` takes the
  item that `starterItem` accepts, `--with` the packages, and each refusal names the other
  option. Both share the community-publisher question (`communityWarning`, `agreed` in
  `cli.mjs`). The reader takes the install way, the npm package, the needs and the choose and
  setup commands from the listing (`artifactSchema`, `chooseCommand`, `setupCommand`).
  `--with` writes the packages into `package.json` for the app's one install, sets them up with the
  code behind `bitakit setup` (`setUpPackages`) and
  chooses replaceable parts with the code behind `bitakit shell use` (`candidateName`,
  `plannedParts`, `chooseCandidate`, all exported by `@bitakit/cli`). It keeps no registry and no
  second install, setup or selection mechanism: a new kind is a new branch in `itemOf`. A listing names
  a needed plugin by its ID only, so the generator adds a needed plugin only when it is one of
  its own features (`optionalPackages`); any other is named in the closing message. `--with` on
  top of a starter is not built.
- What a package needs from an app is stated by what it ships, never by a list of steps
  (`packages/cli/src/setup.mjs`, `bitakit setup <package>`, also run by `create-app --with`): the
  build's records name the operations it exposes and the permissions it declares, and its
  `template/` folder (the one template format, `packages/cli/src/template.mjs`) holds the files only
  an app can hold. The setup only adds: owner and admin get the permissions (an admin only reads
  what has both `read` and `manage`), nobody else, and what the app decided stays. `needs.setup` of
  a listing holds only what a person has to do. Never let a package edit an app in another way
  (no install script, no setup code of its own). Dependencies point one way: this code in the CLI
  reads what a package ships and knows no package by name and no option of create-app.
- What a package fills is read, never declared. `packages/marketplace-format/src/listing-contains.ts`
  holds `pluginParts` (the replaceable parts a `bitakit.plugin` listing counts in `contains`:
  Shell's `layout.*` and `screen.*`, the sign-in screens of `@bitakit/better-auth-ui`),
  `slotManifestSchema` (the build record as far as a marketplace reads it), `packageContains`
  (counts and optional skill descriptions) and `sameContains`. The marketplace reads
  `dist/plugin.slots.json` and `dist/plugin.provides.json` from the integrity-checked npm tarball
  for both uploads and seeds. Pass both to `packageContains`, even if the package has no UI
  candidates. Store its `contains` and optional `skills`. Never ask a publisher to supply these
  facts by hand. The marketplace suggests categories from the part IDs. `chooseCommand(item)` is the Install dialog's "Choose it for
  your app" step (`npx bitakit shell use <package>`, with `--all` unless `layout.app` is all the
  package fills); the Uninstall dialog asks to remove the item's `choose` entries. Add a new
  replaceable part of Shell or of the sign-in package to `pluginParts` in the same change.
- `@bitakit/canvas` is an optional headless client plugin. Its `canvas.session` service
  attaches one foreground editor, reads version, observed draft revision, locale, selection and
  operation metadata on demand, and detaches on cleanup. A replaced view's cleanup cannot detach
  its successor. Keep the document, validation, undo history, and authorization with the editor.
  `@bitakit/email-designer/canvas` adapts its native session. The Workflows editor attaches
  `workflowCanvasView` only on its Steps tab. Keep step inputs, credentials and run data out of
  snapshots. Apply the editor’s existing visibility rules when reading the selection. For example,
  selecting an internal CMS field must clear the shared selection so its ID and label stay private.
  Remote access and live collaboration are separate concerns. Test close, replacement, private
  selections, selection changes and lifecycle cleanup.
- Marketplace discovery uses the same server ranking for the website, `/v1/items?q=` and MCP.
  A README-only hit is related documentation. Check the actual item and its product before
  recommending it. `contains=skills` finds packages with agent skills. `artifact=file` includes
  files across installation methods. Starters require `starters=true` and create a project.
  For the SaaS preset, the public Composer and `GET /v1/plan?with=bitakit/email-designer`
  use the same ordered IDs as MCP `catalog_plan({ items: ['bitakit/email-designer'] })`.
  Inspect inferred official dependencies, permissions, setup and competing screen candidates.
  Resolve missing providers or version conflicts with the developer before running a command.
  A reviewed preview uses the same pinned extra packages as creation. A shared URL resolves
  current listings again. Keep starters separate from `--with`.
  Keep host availability separate from public install steps. A host may have a newer version
  than the page shows. Read `install.installed` when present. Keep the 2:1 cover visible in full,
  use real screenshots for previews, and omit empty card artwork.
- `bitakit login` is OAuth's device authorization (RFC 8628) against the marketplace site's
  `POST /api/auth/device/code` and `POST /api/auth/device/publisher-key` with the client id
  `bitakit-cli`. The site answers with a **publisher key** for one publisher, never a person's
  session; do not add a session, a bearer session token or a personal token to the CLI. The
  browser opens only an address on the marketplace's own origin (`open`). `logout` calls
  `api-keys.current.revoke` with the key itself; `whoami` and `marketplace status` read
  `publish.overview`. `marketplace open` (`openDesk`) only builds the address of the folder's
  item on the publisher's desk (`/publish/items/<id>`, else `/publish`) and opens it: no key, no
  request, since the browser has the person's own sign-in. Tests set `BITAKIT_CONFIG_DIR` so a
  developer's own keys are never read.
- Vendor integrations (`@bitakit/better-auth`, `@bitakit/better-auth-ui`, `@bitakit/query`,
  `@bitakit/strapi`, future CMS and auth providers) live in https://github.com/mvavesal/bitakit-integrations and use only published
  `@bitakit/*` APIs. A gap they hit is fixed and released here first; this repository's apps
  and fixtures install them from npm.
- Settings: Core's `SettingsStore` is the only owner of confirmed values; sections derive
  from `defineSettings` declarations and `ui/settings/page.tsx`; `@bitakit/app-preferences`
  renders them and projects them into URL actions; nothing else registers sections or
  renderers. A server storage re-reads the isomorphic `settings.ts` files it trusts; client
  declarations grant no persistence access. Shell owns the app frame (compound `AppShell`,
  hooks, layouts, slots), its appearance settings and the HeroUI notification surface
  (`app.services.notifications`).
- Better Auth, Better Auth UI and other upstream libraries are used unmodified through
  public exports and configuration: no vendored copies, patches, private imports or fragile
  DOM selectors. Server authorization, sessions and roles stay with the provider; browser UI
  activation never configures the server. Credentials stay in ignored env files.
- Native session cards cannot parse an empty user agent. The standard Better Auth client
  preset normalizes absent/blank list-sessions UA display metadata through its public fetch
  hook, retaining every session/token and delegating caller hooks. Never filter/revoke
  sessions or rewrite stored authentication data to avoid a rendering crash. Check actual
  account/security cards after list-sessions resolves, not only the page's outer heading.
  Organization management tabs require canManage; incoming invitations require verified
  email. Preserve those guards and test both an owner and a normal member.
- Package hygiene: each package's README keeps a source responsibility map; public entries
  are small; styles ship with the owning package (`styles.css` export, `sideEffects`),
  imported once through `bitakit.gen.css`; `packages/README.md` stays the newcomer's map.
- Store README banners and screenshots under the repository-level `docs/assets/readme/`,
  outside published packages. The root README uses repository-relative paths for local
  checkouts; package READMEs use absolute public image URLs for npm installations.
  Publish the referenced repository assets before releasing a package that links to them.
  Remote README images require network access; they are not runtime dependencies. Keep
  package assets eligible for publication and inspect `npm pack --dry-run --json` when
  changing published contents.

## UI rules

- Developer themes are defined once in the host root stylesheet after `bitakit.gen.css`;
  all supported visual packages consume the contract in `packages/ui/THEME.md`. Preserve
  runtime typography variables, semantic colors/radii, border/focus widths and optional
  `--theme-*` shadow/interaction/motion overrides. Keep numeric layout dimensions internal.
  Adapter mappings consume those tokens rather than resetting them inside each control.
  Root inheritance must reach portals and lazy components; reduced-motion preference wins.
  Verify both the default appearance and one distinct developer theme in a packed consumer
  across UI, Shell/toasts, App Preferences, Quick Search, native auth and Devtools.
- Shared screen parts live in `@bitakit/ui/components` and are listed in
  `packages/ui/AGENTS.md`: choices (`Segmented`, `Tabs`, `Select`, `Switch`, `ChoiceList`),
  messages and status (`AlertMessage`, `Notice`, `HelpHint`, `StatusChip`, `StatusDot`), details
  (`DetailsSection`, `DetailsList`, `DetailsItem`), the `SidePanel` (over the page or docked beside
  it) and copy fields. A plugin's screen is built from these; a look that is missing is added to
  the part, never rebuilt beside it. Message tones are theme tokens (`--alert-*`).
- Always use the central components and theme tokens (`@bitakit/ui/theme.css`, Radix Vega
  sizes, Reicon Outline). No local border/radius/shadow/color overrides, no quickly styled
  replacement buttons, dialogs, sidebars, badges or tables. Name a gap instead of inventing
  a visual special case; authorized changes go to the central component.
- Important public UI components and parts expose a few stable, namespaced CSS classes as
  practical entry points for deliberate developer overrides. Reuse existing classes, native
  `:hover`/`:focus-visible` and existing state/ARIA attributes; do not add redundant state
  classes, a class on every wrapper, a styling registry or an exhaustive parts API. The central
  theme remains the default. Plain external CSS can target the documented class directly;
  no Tailwind indirection is required. Document concrete classes and relevant states next to
  their owning UI component or local guide, not in this generic skill.
  Portaled content needs its own stable entry point because trigger ancestry does not reach it.
- Match state/orientation selectors to the actual primitive library: Radix uses
  `data-state` and `data-orientation`, while Base UI uses presence attributes in relevant
  components. Do not copy Base UI selectors onto Radix or rewrite custom Sidebar active
  attributes. Forward orientation to Radix itself, and verify visible tab stacking, active
  indication and mobile overflow rather than only accessible headings.
- Verify CSS layer order in the served output, not only the root source: a package CSS
  side effect can register `components` before `base` and let the reset override controls.
  Use Discovery's package stylesheet metadata and one root integration path. Do not mask
  a cascade defect with per-component imports or local overrides. For loading changes,
  check native menu padding, input layout and button contrast in development and production.
- A deliberately light nested surface inside a dark host must rebind the central
  `--control-surface` token as well as semantic colors. The dark root resolves that alias
  before inheritance; changing only `--background` or `--card` leaves outline controls dark.
  Keep the existing Button variants and control-depth implementation; scope the theme tokens
  on the surface and verify closed, open, hover and focus states in the browser.
- Default Radix tabs must not retain the line variant's invisible underline geometry:
  opacity alone can still enlarge scrollHeight and create a vertical scrollbar. Hide that
  pseudo-element for the default variant; check the rendered strip and keyboard focus at
  desktop and phone widths.
- Check installed/packed plugin discovery: its manifest must be accessible through the
  package export used by Discovery, and styles/theme metadata must actually be collected.
  A host's manual plugin composition can hide a skipped installed package.
- Out-of-the-box styling acceptance uses a clean generated app with packed packages,
  including optional visual plugins, in development and production. Extend the existing
  generated-app verification workflow with rendered checks; a source import, successful
  doctor result or text-only browser smoke check does not establish cascade correctness.
- CSS loading safeguards must cover future plugins: establish the layer prelude before
  plugin CSS and validate the emitted import graph against baseline/theme ownership.
  Include negative plugin fixtures and lazy-load checks. Scope guarantees to the supported
  integration; unrestricted global CSS is not isolated merely by using cascade layers.
  Installed visual packages export `./package.json` and declare `bitakit.styles` separately
  from intentional `bitakit.theme` contributions. Discovery follows local CSS imports and
  explicit/wildcard emitted JS exports and literal relative/vendor imports, including
  extensionless CSS aliases. Computed runtime imports and unresolved required entries fail
  with named diagnostics. Missing optional peers are unavailable until installed and then
  audited. Vendor CSS can only import targets validated in the eager root graph; plugin-owned
  JS CSS imports remain rejected. Do not claim isolation from runtime style injection.
  Invalid watched CSS must
  invalidate the generated entry and recover after correction, never silently retain stale CSS.
- For settings identity changes, test a new identity's queued save while the previous
  identity's save is unresolved; every queued write must settle without crossing identities.
  Generic service subscriptions must preserve method receivers, including class services.
- Status is conveyed by text and accessible icons, never by color alone. Loading, empty,
  error and pending states belong to the affected surface.
- Confirm consequential actions with `confirm` (target and consequence named, cancel
  without mutation, protection against double execution, re-check context after the
  answer); no blanket dialogs for harmless actions. Server authorization remains binding.
- Responsive behavior is mandatory for every new or changed surface: narrow, medium and
  wide viewports, long unbroken content, missing images, no horizontal page overflow; table
  scrolling stays inside the table container; one table implementation for all sizes.
- Dialogs use the shared `DialogHost` and semantic sizes (`dialog: { component, size: 'wide' }`); measure
  rendered widths, do not only read CSS classes. Boolean `data-*` flags are set as
  `value || undefined`. `Field` stays a direct child of `FieldLabel`.
- Explicitly local demos must not present login, invitations or tokens as real, and add no
  database access.

## Verification workflow

- Dev loop for discovery, groups or lifecycle changes, checked in a running app, not only a
  build: a new action file in a rendered group appears without restart; a changed title and
  a removed file update without duplicates; a new group is visible only where the host
  renders it; a navigation action opens a real page as a native link; disabling a plugin
  removes every contribution and cleanup runs; language, form state and organization
  switches survive where affected.
- Headless tests: `mountPlugin(directory, { id?, plugins, services, configOverrides })` from
  `@bitakit/core/testing` discovers one plugin folder like an app (the ID comes from
  `plugin.config.ts` or the folder); `plugins` takes further plugin folders or `definePlugin`
  stubs (a scaffolded plugin needs a `shell.navigation` slot stub); it awaits `ready`, records events, types `execute` by action
  ID and releases everything on failure. React tests use `renderWithBitaKit(element, { plugins, services })`
  from `@bitakit/ui/testing` (jsdom supplied by the test, events recorded). Keep services,
  actions, events, configs and `setup.ts` free of JSX and guarded against browser-only APIs.
  `bitakit add test <plugin>` writes an app's first such test (with the Shell stub when its
  Actions target `shell.*` slots) and prints the missing setup without editing `package.json`.
  Server halves use `mountServer(directory, options)` and `identity(...)` (see the server half);
  test every exposed operation as a member, a member of another organization and signed out.
- Auth providers check themselves with `assertAuthContract(service, { signIn })` from
  `@bitakit/core/testing`; it fails with the broken contract rule (snapshot stability,
  unsubscribe, string `user.id`, awaited `signOut`, valid `paths`).
- Chain: `npm test` (every package, including Core's server type test and kernel performance
  gate), `npm run format:check`, `npm run verify:generated` (packed packages, every generated shape, install, types, build,
  browser smoke), `bitakit doctor` in generated apps, `npm run build:docs` for the docs site.
  Run the checks relevant to the change; do not rerun green suites without new changes.
- When adding cross-package imports, verify the exports of the oldest accepted published
  dependency, including optional peers used by testing/server entries. Workspace linking can
  hide missing exports; Changesets does not necessarily raise a still-compatible peer minimum.
- Package discovery checks include npm dependency aliases, nested TypeScript source entries,
  and the version of code and CSS actually loaded. Metadata checks cover app-label fallbacks,
  every title consumer, and warnings retained when an already-bound definition is rebound.
  Compare CLI and runtime inspection without treating physical record keys as logical identity.
- Release: a change to a published package's shipped content adds a changeset (`npm run changeset`);
  `release.yml` on `main` opens the "Version packages" pull request and, once it is merged,
  publishes through npm trusted publishing. Generated apps depend on the release line
  (`^0.2.0`), so create-app may be released alone; a template that uses a newer API raises that
  package in create-app's `minimumVersions`, or in the `dependencies` of a package's own
  `template/` (pnpm 11 skips releases younger than a day, and old lockfiles keep old patches). The
  CLI's minimum follows create-app's own dependency, which Changesets raises. Never bump versions
  or publish by hand. Doctor's version check wants every installed `@bitakit/*` package of an app
  on one release line, so a package of
  another repository under that scope (the integrations, the shells collection) carries
  BitaKit's line and starts at its `.0`. A published package that
  ships `dist` is built before packing by `build:actions` (the release Pack job runs it) or by its
  own `"prepack": "npm run build"`, never by both; `scripts/check-package-builds.mjs` fails otherwise. Inspect
  `npm pack --dry-run --json` for a new package.
  A new peer minimum may target the same pending release when the supplying package has a
  changeset; the version guard verifies the actual Changesets plan through directly declared
  read/config/pre/assemble libraries. Do not use `changeset status` in a history-independent
  guard: it also compares against the base Git branch. Verify source archives and shallow,
  detached PR checkouts without local branches. Keep local development
  dependencies compatible with the workspace and verify installation from a release preview.
- create-app installs with the package manager in `npm_config_user_agent` (`--package-manager`
  overrides); plugin packages stay npm workspaces. Yarn 1 runs the bin named after the package,
  hence the `create-app` bin beside `create-bitakit-app`. A package that depends on a library
  with peer dependencies (Shell on HeroUI) declares those peers itself, because Yarn does not
  install peers. Verify other package managers with packed packages (`--packages-dir` writes
  npm `overrides`, Yarn `resolutions` and `pnpm.overrides`).
- UI consistency is an acceptance criterion: central components and tokens, keyboard
  operation, narrow viewports, light and dark, computed styles in a browser. A successful
  build is not a visual check; package or DOM tests are not a full-host check.
- Tests must still cover the real user path after a UI rebuild. Browser tests use isolated
  Better Auth memory data, never shared accounts; keep test keys out of logs and screenshots.
  Keep public auth forms mounted during native session revalidation on browser focus.
  Put protected pending screens after public-route handling. Test Tab, visibility refresh,
  native account switching and organization changes without replacing upstream session state.
- A framed live demo must request the current snapshot after parent listener registration
  and frame load; a one-time unsolicited post can arrive before parent hydration. The demo
  bridge answers through its existing public runtime reads, with origin/source checks on
  both sides. Do not create a second settings owner to repair a missed initial report.
- In a Next app with separate marketing and playground root route groups, the current CLI's
  `rootLayouts` only checks the top-level layout paths. Provider/CSS diagnostics can therefore
  miss the valid group roots. Inspect the owning group's imports and verify the actual app
  route; never mount a second runtime on a marketing page just to satisfy this heuristic.
  Record the diagnostic limitation instead of reporting Doctor as passed.
- When a deployment builds local BitaKit workspaces, run installation from the repository
  root with development dependencies included before building packages. An install scoped to
  the host app can omit the shared package toolchain/types even though the app itself installs.
  Configure the deployment's existing install/build commands; do not add host runtime wiring.
- Doctor is the place for wiring checks (missing providers for `requires`, plugin dependency
  cycles, undeclared slots, unreachable pages); add a check when a confirmed integration
  mistake can be detected mechanically. `bitakit init` wires an existing Next or TanStack app.
  Follow rendered local provider wrappers and real root CSS imports, not matching source
  strings or unused imports. Doctor establishes static wiring, not computed visual correctness.

- Distinguish awaited in-process runtime replacement from framework Fast Refresh. The supported
  Next add/edit/delete paths are verified after the watcher/provider corrections described in
  Development refresh below. Structural provider changes and changes outside a React refresh
  boundary can still reload. Runtime replacement and file-discovery refresh need separate evidence.

## Deprecation policy

- There are no runtime shims. The 0.1 helpers (`provideService`, `defineURLAction`,
  `defineDialogAction`, `definePage`, `defineView`, `defineSetup`, `defineServiceInterceptor`,
  the object form of `defineService`, action `resolve`/`watch`, `publicServices`,
  `appExtensions`, top-level `pages`/`views`/`providers`, `events.watch`, `useWatchEvent`,
  `withFoundation`, `@bitakit/next/generated`, `createFoundationConfig`,
  `foundation.config.ts`) were removed in Phase 5. Do not reintroduce them; `bitakit migrate`
  is the codemod and `bitakit doctor` names the old spellings.
- When an API changes, update in the same step: Core tests, the CLI templates
  (`packages/cli/src/templates.mjs`, the single source for `--sample` (`sampleFiles`: `todos`
  plus an `activity` plugin that extends it through `todos.changed` and `todos.footer`),
  `bitakit add` and plugin packages), the agent rules (`packages/cli/src/agent-rules.mjs`, shared
  by create-app and `bitakit init`, held to one screen by a test), the app skill and its recipes
  (`packages/cli/skills/bitakit-app-development/`, whose snippets must compile in a `--sample`
  app), this skill, the private target API
  (`.private/bitakit-enhancement/target-api.md`) if the contract moved, the package READMEs, the docs site and the
  private TODO.

## Maintenance

- Keep source identifiers and comments in English. Document public APIs and important
  non-obvious functions with their purpose, ownership/lifecycle and failure constraints.
  Remove stale comments and unused material after checking references; keep required
  migrations and compatibility contracts. Update guidance with the implementation.
- Keep this skill a maintained guide, not a copy of the code: durable rules and invariants
  only. Record a new confirmed mistake as a rule or a check scenario here, and move resolved
  review episodes to `.private/bitakit-enhancement/review-history.md` ("History") as one line each.
- Before finishing, check code, skill and affected guides for contradictions. Mark roadmap
  items done only after implementation and verification. If a phase makes the generated
  AGENTS.md longer, the phase added complexity.

### Composable multi-page settings

- App Preferences owns `app-preferences.navigation`, `navigation.footer`, `page.body`
  (keyed by existing catalog ID), `page.after` (list) and `page.toolbar` (Actions). Authors
  still declare settings/pages once; the adapter owns derived references, not a second
  settings catalog/value store. Source and host stop revoke projections; compatible host
  updates restart composition readers, so affected Settings projections may still remount.
  Keep that limit explicit; unchanged service identity does not prove a Settings draft survives.
- `useSlot`/`PluginSlot` accept `entryKey` for a keyed outlet. A slot file may export a typed
  `when: SlotPredicate<'slot'>`; it filters each outlet's parsed payload, not shared status.
  Use Action `visible` with mapped input or service/setting hooks for reactive widget behavior.
- Settings page `boundary` is an opaque component around the complete host-rendered page,
  including extensions/toolbar; extra pages inherit it or override it. Preserve custom
  `{ section, renderField }`, `showHeader`, and existing access UI. Do not render protected
  extension slots outside the owner's boundary or infer authorization from visibility.
- Disabled navigation keeps a plain anchor without `href`; only enabled links use the host
  router Link, which may require `href` (for example Next.js).
- `linkProps({ href })` adapts a contextual URL through existing safe-link/disabled/native
  navigation behavior. Settings uses it for route-base and query preservation. Do not bind
  a displayed query URL while dispatching navigation to a different URL.
- A link Action in a Radix menu item routes on the client and cancels its click, so Radix
  never selects the item and the menu stays open. Menus control `open` and close it through
  `linkProps({ onExecuted })`; `StandardActionMenu` does, with a jsdom regression test.
- `bitakit build` includes `settings.ts`, custom/extra settings pages, page boundaries and
  slot predicates; derived SettingsMap types use the same file normalizers as app discovery.

- `ui.settings.component` remains the default page; `ui.settings.pages` adds named pages
  with standard section metadata and an opaque component. The discovered settings page can
  export the same object. Never create fake plugins or host registries just to add pages.
- The pure catalog in UI is shared by `useSettingsCatalog` and App Preferences action
  projection. A section's `visible` rule becomes its navigation Action's `visible`; the
  settings pages read that Action through `useSettingsSections()`, never a second evaluation. Keep stable page IDs separate from owning plugin metadata; fields remain on
  the default section and values remain owned by Core.
- The host owns the single page heading. Embedded organization content retains its toolbar,
  but omits its page heading. Wait for runtime readiness before reading organization services.
- Personal invitations belong under Account; organization profile and management have separate
  routes. Management content and server checks remain permission-bound on direct navigation.
- Destructive organization controls use a separate standard Card after the save form and a
  destructive Button, with accurate irreversible-action copy and the existing confirmation.

- Account Profile and Security are independent settings pages; native security cards remain
  grouped on Security. Export content independently for host composition. Organization
  appearance and general fields share one form/card and one end-aligned save control inside
  that card; destructive actions retain their own separate card. Use verified Reicon symbols
  appropriate to each page (envelope for personal invitations, shield for security).

- Settings card actions align at the logical end, per the user preference (right in LTR).
  Apply this in the shipped theme adapter and shared components, never app CSS. Target
  public action slots and direct form submit controls; leave password adornments untouched.

- Empty surfaces use the shared theme's `data-slot="empty"` components-layer default:
  dashed border, `--border-width`, and `--border`. Keep owning package primitives free of
  competing border-style utilities; normal host utilities may deliberately override it.

- Plugin details enumerate settings by owning plugin ID, including additional pages and the
  overview plugin itself. Use the shared PageHeader `before` slot for back navigation. A
  custom settings page owning its header declares `ui.settings.showHeader: false`. Long
  plugin lists and details share SettingsShell's content scroll area; their headings and search
  flow with the page. Do not add a nested list/detail viewport: short windows otherwise show
  two competing scrollbars. The shell breadcrumb remains outside the content scroller.

- Scroll regions containing standard cards need inner spacing for their outward rings and shadows; otherwise overflow clips the top and side borders. Verify the rendered edges, not only scroll geometry.

### Plugin catalog metadata

Plugin metadata may declare `tags: readonly string[]` and `coverImage`. Tags are optional,
case-sensitive catalog labels (prefer short stable lowercase names such as `security`),
not permissions or dependencies. The catalog derives the tag choices from installed plugins;
there is no tag registry. Multiple selected tags match any selected label and combine with text search; `pluginTag` and
`pluginSearch` are nuqs URL state and survive detail/back navigation. Existing plugins without
tags remain visible when no tag is selected. Names, descriptions and tags participate in text search.

Declare metadata in `definePlugin({ metadata: { tags, coverImage } })`, local
`plugin.config.ts` metadata, or package.json `bitakit.tags` / `bitakit.coverImage` with top-level legacy fallbacks. Discovery and package builds preserve both fields. Covers are optional;
missing, unsafe or failed images use the plugin icon (or the standard puzzle fallback).

App Preferences uses central Card/Item/Badge primitives with no pagination; the settings shell
owns scrolling for the plugin list and details.
`pluginView` (flat by default, or grouped) and `pluginBundle` join search/tag/status in nuqs.
Grouping uses Core's `groupPlugins` and inventory membership; repeated rows share the existing
runtime toggle and the total counts distinct plugins. Keep central spacing, focus and theme tokens.

Package descriptive fields come from package.json; `bitakit.title`, `tags` and `coverImage` win
per field over valid legacy metadata for installed packages. Local and explicitly included
plugin.config metadata keeps its old precedence; package fields fill gaps. Builds retain the
npm-name fallback in metadata.name for existing consumers.
`projectPluginMetadata` (Zod shapes) is the shared pure projection; keywords stay separate from tags.
`projectPluginMetadataSources` labels ordered inputs with concrete source locations. Metadata and
package warnings are classified by their producers, never by regex matches against filenames.
Use Core's `pluginDisplayTitle(metadata, fallback?)` for canonical title before legacy name;
consumers apply application translations and explicit settings section labels first. The app's
npm identity does not replace its default display label. Generated package-name fallbacks are
identity, not authored title conflicts. Rebinding preserves prior metadata warnings and their
manifest locations; folder diagnostics project all sources once in their effective order.
Host provenance uses `withPluginOrigin` and `getPluginOrigin`, bound to definition objects, never
parallel ID arrays. Internal copies preserve it; unrecorded replacements are unknown. Membership
is derived for local/app modules, declared for memberOf IDs, general for exactly ['*'], otherwise
unspecified. Full package/bundle names compare lowercase; runtime IDs, versions and paths do not.
Known bundle labels come only from host `bundles`; unresolved claims stay visible.

Installed static IDs come from bitakit.id or the version-1 sidecar's additive pluginId. Contradictory
IDs fail before entry import; old sidecars without an ID do not override a manifest ID. Never
predict an installed ID from its package name. The one historical packagePluginId build rule lives
in Discovery and is shared by CLI and Core testing. Static evidence accepts the runtime's
nonempty string ID contract, including numeric-leading build IDs. Inventory keys resolved physical
manifests; activation preserves the first lowercase name in sorted breadth-first traversal from
root dependencies, following only selected packages. Unselected copies and their exclusive
dependencies contribute no plugins, hooks, styles or slots. CLI inventory exposes selected:false
separately from enablement; Info and Doctor report selection and static ID conflicts. Physical
record keys may change with hoisting. Nested selected client imports use enhanced-resolve's
browser/import conditions at the owning edge; direct entries remain host-resolved package imports.
Custom bundler conditions are not inferred for nested entries. Nested TS/TSX imports omit source extensions; code
and CSS both follow the selected physical copy. Catalog selection accepts dependency aliases
and canonical package names while retaining canonical provenance. Known startup collisions
fail generation; optional complete catalog pluginIds sets fail before a new load. Multi-plugin
manual loaders and post-load checks remain supported. Info/Doctor skip package entry and discovery
hook execution; Doctor still audits styles. Upgrade Core and Discovery together. This adds no
installer, admission policy, alias history or automatic dependency inference.

Package-discovery compatibility checks must compare activation before and after a change, not
just inventory records: include duplicate physical versions with both known and unknown static
IDs, and preserve the bundler's browser/import conditions for nested package entries. Verify that
every ID emitted by the existing package build remains readable by static discovery. Diagnostic
checks must cover local metadata precedence and concrete source attribution; a filename containing
`metadata` or `bundle` must not change a warning's category or recommended repair.

- Protected organization settings must wait for an installed auth contract and render an
  actionable sign-in state when it settles without a user; never infer perpetual loading
  from an organization snapshot that has not loaded. Standalone organization demos without
  auth remain supported. Distinguish signed-out, management denied, and no selected
  organization with standard Empty composition; retain readable member profile details.

- Empty primitives use content-sized `flex-none` by default in every visual owner; parent
  flex layouts must not silently stretch some empty states to full-page height. Keep their
  shared padding/media/title/description and dashed theme border consistent. Authentication,
  management authorization and invitation email-verification failures are distinct states.

### Theme-management ownership

The online onboarding guide is `apps/docs/content/docs/concepts/theming.mdx`; definition,
Action/service, storage and CSS details live in `reference/theming.mdx`. Keep these aligned
with Shell's README and `packages/ui/THEME.md`. Distinguish app JSON discovered at build time,
runtime personal copies, CSS presets and host baseline CSS. Theme IDs come from the definition,
not filenames. The pre-paint script restores mode only, not personal theme tokens.

App Shell owns theme management and its Appearance experience. Keep the existing visual
finish as BitaKit Default; incoming sample CSS must not replace it. Discovery owns collecting
app theme files, while Shell owns runtime selection and editing. Package styles need Tailwind to
compile the root stylesheet (it inlines imports with the `style` condition, `@apply` and
`@source`): keep the framework's own integration (create-next-app's `@tailwindcss/turbopack`
loader rule, or `@tailwindcss/postcss`/`@tailwindcss/vite`). create-app and `bitakit init` wrap
`next.config` instead of replacing it; doctor warns when the integration is missing. Persist user-created named
copies through the existing settings storage contract, not a parallel store or writes to
source files from the browser. Preserve original themes and light/dark variants. See
`packages/shell/README.md` for the theme file format and lifecycle.

Shell now registers the `themes` service through `defineService`/`provides`, with
`shell.selectTheme` and `shell.saveThemeCopy` using `defineAction`. The hidden user setting
`shell.themeLibrary` atomically owns selection and personal copies; no parallel persistence
or confirmed state exists. Additional theme definitions can be passed in Shell options.
Source-qualified keys distinguish Shell, app and personal themes; duplicate display names
are allowed. JSON tokens now project onto the document root with light/dark selection and cleanup on switching or unmount. Discovery collects app `src/themes/**/*.json`; Shell builds its bundled `themes/*.json`.
Plugins ship themes the same way: discovery reads `themes/<id>.json` of every enabled local plugin
and of every startup plugin package (`bitakit build` copies the package's `src/themes/` to
`dist/themes/`, beside `plugin.js`), only when Shell is installed, and passes them to Shell's
`pluginThemes` option by plugin ID (`readThemeFiles` checks `id`, `name` and unique ids and names
the file on failure). Their keys are `plugin:<pluginId>:<id>`, so equal ids from different plugins
never collide. An installed theme is offered under Settings → Themes, never selected by itself.
`bitakit add theme <id>` writes the starter file in the app, an app plugin or a plugin package; the
provides record lists the themes, and a package with themes but no pages or parts is page sort
`theme` in the marketplace.

Agent skills follow the same path without a runtime role: a plugin ships `skills/<name>/SKILL.md`
(Agent Skills frontmatter `name` = folder, `description`; no `metadata`, the install stamp owns
it). Discovery only lists them (`describeModule().skills`, `describeBitaKit().packageSkills` from
`dist/skills/` beside a package's entry); generation never reads them. `bitakit build` checks and
copies them, the provides record lists them, and a package with skills and nothing else is sort
`skill` (no pictures required). The CLI's one copier (`agent-skill.mjs`: `writeSkill`, the stamp
with `bitakit-source`) installs BitaKit's and the packages' skills; `writePackageSkills(root, {
update })` runs from `bitakit init [--update-agent-files]` and is the entry for the app generator,
never on dev or build. Edited copies and copies stamped by another source are kept; two sources
with one name install neither. Appearance uses standard controls and react-colorful for palette editing. Source file collection is build-time; personal persistence and switching are runtime.
Theme files exchanged as downloads, imports or agent output go through `parseThemeFile`
(`themeFileSchema`): known token names from the generated `themeDefaults` only, and values without
resource-loading functions (`url(`, image functions), escapes, `;`, braces, `<`, `>` or `@`. Keep
that rule regex-only so the build-generated `dist/theme.schema.json` enforces the same check.
Bundled and app themes are trusted and stay on `themeSchema`, which accepts and drops `$schema`
so downloaded files work in `src/themes/` unchanged (`themeCatalog` strips it). The agent recipe
for theme files lives in the Shell README ("Theme files"); the app skill links to it rather than
copying it. Imports open as an unsaved
personal draft with a fresh ID and save through `shell.saveThemeCopy`; no separate import store.
The bundled array has an explicit `readonly ShellThemeInput[]` type: `satisfies` alone infers
optional undefined token keys across heterogeneous palettes and breaks the service input type.
Shell exposes Themes at `/settings/theme` and Layout at `/settings/layout` in the same
Appearance category; Layout reuses fields from the original Shell settings catalog.
The live preview serves both selected themes and unsaved drafts. Its generated defaults reset
optional effect tokens to CSS `initial`; scan multiline `var()` references as well, otherwise
an active flat theme leaks its gradient/shadow overrides into a raised draft preview. Keep a color picker's
portaled content outside InputGroupAddon in the React tree: the addon's click-to-focus
handler otherwise receives slider clicks and closes the picker by focusing the text input.

Native scrollbar appearance is owned by the central theme base layer, including settings
page containers. Do not style individual pages to make their scrollbars thin. Radix
ScrollArea is still used where a constrained component owns scrolling (for example tables).

Custom settings pages may use the provided `renderField(field)` composition callback to
retain canonical SettingField behavior instead of recreating controls. Theme editing uses
`shell.updateTheme` for personal copies only; originals remain immutable. Draft previews
must stay scoped, including portaled dialogs, and must not mutate confirmed settings.

Standard settings sections retain their content minimum height inside the padded scroll
container; otherwise flex shrink lets descendants overflow past the bottom padding and clip
the last card. This also applies to pages that own their heading (`showHeader: false`);
heading ownership does not change the shell's scroll or padding ownership.

Theme choices reuse central FieldLabel/Field/FieldContent/FieldTitle selection cards and
RadioGroup/RadioGroupItem from `@bitakit/ui/components`, matching App Preferences color scheme
controls. Font menus use the shared Button and DropdownMenu radio primitives. Do not copy
Select into Shell or give selection wrappers local radius, shadow, border or padding overrides.
Only the inner illustrative sample may show the option being demonstrated. Color editing uses standard InputGroup composition. Preserve imported
custom radius/shadow/font values until the user chooses a replacement. White/transparent
swatches need a theme-token border; copy controls provide accessible success/failure feedback.

The central theme must cover Select triggers as well as Button triggers; verify both generated
settings and custom settings controls. A disabled shadow must preserve composed border/focus
rings. Save-and-apply retains the editor and updates the same personal theme on later saves.

Generated settings Select triggers now compose the existing shared Button through Radix
`asChild`, retaining combobox semantics and runtime setting behavior. Their popup uses
anchored positioning and standard menu padding; the Notification position open popup was
verified in the browser. Central shadow coverage alone did not correct trigger geometry.

Personal themes can be removed through `shell.deleteTheme` and the existing confirmation
flow. The service rejects deletion of original themes and atomically selects BitaKit
Default when removing the active personal theme. Theme options show source and light
palette swatches; same-name entries from the same source also show a display ordinal.
Color-picker pointer geometry is a functional circular exception in the central theme.

The theme preview has its own Light/Dark controls. They change draft preview tokens and
the sample dialog only, without writing `shell.mode` or applying the draft to the app.

SelectControl renders declared option icons via the existing icon binding. Density uses
the same cards control as layout. The Appearance notification test is a Shell action
using the existing notification service, not another toast implementation.

Better Auth UI re-exports its identical Button, Input, DropdownMenu, Field, Label, Badge,
Separator and Tooltip from the existing UI components entry. Do not restore copied
implementations for these controls; keep the owning package files as named export facades.

### Authoring and migration workflow

For human or AI-assisted authoring: read the owning slot contracts with `bitakit slots --json`
(IDs with `bitakit info --json`) and generated SlotMap, use `bitakit add` templates, implement
the smallest service/Action/UI files, then generate, typecheck, Doctor and exercise the real
outlet. Static unknowns require source inspection, not guessed IDs. `add settings-page <plugin>`
retains canonical fields; App Preferences owns navigation/body projection. Explicit navigation
migration requires `--navigation-slot <target>`; preview and review, preserve groups, handle
ambiguous spreads manually. Run Core reconciliation/inventory, UI reconciliation/slot and CLI
command tests when changing these contracts. Never put private comparisons or test logs in
public documentation.

The consumer-facing `bitakit-app-development` skill is shipped from `packages/cli/skills/` and
installed by create-app/init into both `.agents/skills/` (Codex and most other agents) and
`.claude/skills/` (Claude Code): `SKILL.md` plus `references/`, without the folder's human README.
Generated `AGENTS.md` names it for app feature work. A folder that already has a SKILL.md is
preserved whole; `init --update-agent-files` replaces it only when its frontmatter `metadata` stamp
(`bitakit-version`, `bitakit-checksum` of the files as shipped) proves it unedited, and replaces
the BitaKit-owned `AGENTS.md` block. Compare installed copies with `readSkillFiles` and
`bundledSkillFiles` (stamp ignored), never byte by byte; the source SKILL.md has no `metadata`.
Its recipes extend the `--sample` Todo plugins (`todos`, `activity`) with `about`, `summary`,
`print` and `todos.toolbar`; keep those names consistent. `worked-example.md`, `data-and-api.md`,
`server.md` and `best-practices.md` instead build a standalone `bookmarks` feature (plus
`sharing`) in a create-app app without the sample; `server.md` holds its server half
(`server/services/store.ts`, `server/actions/add.ts` and `remove.ts`, the route and the
`requestContext` provider, its server test) and `data-and-api.md` adds `server/actions/list.ts`,
the client service and the test of both halves. Each full file is introduced by a line ending in
its backticked path and a colon (server.md marks excerpts with a `// path` comment); when
changing them, write those blocks into a fresh `create-app --no-sample` app with zod (and
better-auth for the provider example) and run typecheck, doctor and the tests (the data recipe's
test replaces the worked example's). Templates and docs name their data
concretely: the sample service is `todos.list` (state `todos`), and `add plugin --example` writes
`<plugin>.list` (state `entries`, type `Entry`). Keep this repository skill focused on package and
framework implementation, not
duplicate app-author instructions. When changing delivery behavior, verify both generated copies
and existing-file preservation in create-app and CLI tests. create-app also targets an existing
folder that holds only version control, editor and agent files (`keptEntries` in
`packages/create-app/src/existing-folder.mjs`): it generates in a staging folder on the same
filesystem and moves in without replacing user files (managed AGENTS.md blocks once,
`claudeFileFor`, missing `.gitignore` lines ahead of the user's, root text files also through links
inside the folder, folders entry by entry, SKILL.md folders whole, other kept files reported).

Plain Doctor runs local health and read-only update checks once per invocation.
`doctor --check-updates` focuses on updates; `doctor --update` is the explicit mutation path.
Bound lookup duration and report unavailable registry results without suppressing local diagnostics. `doctor-updates.mjs` composes
`npm-check-updates` (registry/auth, range/peer filtering), `package-manager-detector` (native
commands) and `semver`; do not add a registry catalog or a second dependency solver. Candidates
are advisory, not a full installed-graph compatibility guarantee. Unknown results prevent
mutation. Native upgrades target declared official packages only, retain project constraints
and refuse release-line or peer selections they cannot enforce. Refresh agent files through
the project-local CLI's existing `init --update-agent-files`; preserve custom skills and
external/global CLI installations. The consumer skill only routes explicit user requests to
these commands; it never schedules or duplicates checks. Focus verification on local registry,
auth/error handling, peer constraints, package-manager targeting and refresh failure ordering.

The consumer skill routes bootstrap and plugin-guide examples to `references/create-app.md`
and `references/plugin-guides.md`. Recipes load on demand; checks follow the task (prose-only,
behavior, UI), and existing user authorization is retained. Select compatible package versions
within the release line, not another package's exact patch. Keep concrete plugin specifications
in their owning guides. Reuse CLI commands and app scripts; additional skill scripts need a
demonstrated gap rather than a duplicate implementation of scaffolding or diagnostics.

### Positioning

Every entry surface (root README, docs introduction, package READMEs and descriptions,
generated README and AGENTS.md, create-app help) preserves this positioning:

- Shared identity: "BitaKit is a composition layer for building apps with AI agents."
  The string lives in `bitakitIdentity` (`packages/cli/src/agent-rules.mjs`); a CLI test checks
  the docs introduction and the agent rules against it. The root README uses independent
  editorial wording: an AI-friendly composition layer for extensible apps, designed for
  developers and AI agents to work together.
- Message: BitaKit is not another framework. It sits on top of the framework you already use,
  through an adapter (Next.js supported, TanStack Start experimental), and gives every feature a
  predictable place and explicit contracts. Developers and AI agents extend an app with small,
  local changes and get Actions, events, slots and settings without rebuilding them.
- Pillars: a layer, not a framework · one map for humans and AI agents · extend, don't rewire ·
  mechanisms included, not rebuilt · honest boundaries.
- Server plugins may be claimed as shipped (16 November 2026): a plugin's `server/` folder with
  operations, `access`, `remote` and the built-in JSON transport, proven on Next.js (TanStack
  Start has a route template). Do not claim OpenAPI, oRPC, MCP, streaming, package server halves
  or a backend framework.
- Do not claim: "any framework" (only Next.js is proven, also for the server half); that one
  Action appears everywhere automatically; "extend without touching anything"; "isolated
  plugins" or a sandbox; `npx …@0.2` before publication; that plugin pages are ordinary framework or server pages (they are client
  components behind the adapter's catch-all route); that every app ships agent rules (create-app and
  `bitakit init` write them); that `settings.ts` alone gives a Settings page (App Preferences
  renders it); that BitaKit makes agents safe or correct. Never cite probe or test-log numbers.
- Package descriptions name BitaKit and never Foundation; a CLI test enforces it.

### Developer documentation

- The canonical developer handbook is `apps/docs/content/docs`. Keep API explanations and
  tutorials there; package READMEs are short entry points linking to it. Use relative source links
  for repository navigation so they follow the current branch. Published README links must
  target a verified public handbook URL; do not assume new pages already exist on `main`
  or that repository-relative source links work from an npm installation.
  Root `docs/` holds development plans, architecture decisions and shared README assets, not
  another API manual. Transfer unique, verified content before removing an obsolete guide;
  update incoming links and package publication lists in the same change.

- Use TypeScript (`.ts`, or `.tsx` for React) for documentation and new feature examples by
  default. Derive types from the existing definitions and check snippets in strict mode;
  do not hide missing contracts with `any` or casts. Use JavaScript only for an explicitly
  JavaScript-focused example or an actual tool file. Standalone examples must name their
  execution requirements; running TypeScript with type stripping does not typecheck it.

- For help illustrations and architecture/flow diagrams, follow the canonical
  [visual style and reusable prompt](documentation-visuals.md). Use one consistent simplified
  UI style with clear callouts; supplement small code examples with accurate visuals showing
  where contributions render. Preserve the same style across future generations. Keep the
  clickable region with its code directly in the relevant subject section; do not add a
  separate visual gallery or repeat the same example below the explanation.

- Teach with one evolving feature, by level: Basic is a page, then a service and an Action;
  Intermediate is a setting; Advanced is an event, a slot and a second plugin that extends the
  first through them without editing it. Each lesson ends with "What you have now": what the
  step gave and how other plugins extend it, limited to shipped behavior.
  Each first sample shows only fields needed for its visible result; no option catalog,
  lifecycle hook, dependency, schema, event or manifest until the lesson needs it.
- The Introduction gives the identity, the problem, the boundaries ("What BitaKit is not") and an
  additive visual example first. Start here is page-first: a plugin is its folder, and its first
  file is a page; `definePlugin`/`plugin.config.ts` come later, when a plugin needs metadata. In this overview, optional explicit Action/slot IDs are shown
  with a file-inference comment so their cross-plugin references are understandable.
  **Start here** then teaches the Counter step by step. Keep illustrative previews distinct
  from a future code playground; source examples must use the real APIs and owning slot contracts.
- Explain file conventions and programmatic APIs as two ways to compose the same plugin model.
  Predictable paths help both developers and AI coding agents find the owning feature. Automatic
  discovery assumes a configured adapter/provider and supported default exports; do not imply
  browser filesystem scanning or that registering an Action automatically renders a control.
- Present extensibility as local feature ownership and explicit service/event/slot contracts.
  These reduce accidental coupling and changes to shared foundations; do not promise that
  adding plugins cannot cause regressions or that folder boundaries enforce isolation.
- Introduce each learning-path concept in plain English before its first code block, with
  one concrete use and a descriptive Read more link. Explain "extension point" as a place
  other plugins can extend; distinguish declaring a slot from placing its UI outlet.
- State prerequisites, exact file paths, whether a block replaces a file or edits a property,
  and what the reader should see after the step. Keep one clear next link.
- Put complete property tables and independent advanced examples in reference pages.
  Preserve their depth; link from the short guide rather than inlining every option.
- Keep root/package/generated READMEs aligned with the learning path. Verify the documented
  snippets in a generated app; do not guess API shapes or imply an unpublished API is on npm.
- The docs follow Diátaxis; `apps/docs/AGENTS.md` maps sections to folders and says how each
  kind of page reads. Navigation lives in `meta.json` files, so a page moves between sections
  without a new URL; list each page in exactly one `meta.json`.
- Sample apps in `examples/` are the tested source of how-to code: change the app, run
  `npm run verify:examples -- --only <app>` (packed packages, typecheck, doctor, build, browser
  walk-through from `scripts/fixtures/example-checks.mjs`), then copy the file into the guide.
  `apps/docs/tests/example-snippets.test.mjs` compares every file-titled block with the sample.
  Writing the samples found real defects the unit tests missed (a JSON theme failing typecheck,
  pnpm resolving an older Shell, Yarn missing HeroUI peers); keep walking samples in a browser.
- Install and create commands use `npm` code blocks, which Fumadocs turns into remembered
  npm/pnpm/yarn/bun tabs. Use `npm create @bitakit/app@latest <dir> -- <options>`; the `npx`
  form converts to `yarn dlx`, which Yarn 1 lacks, and `npx bitakit` would become `pnpm dlx`,
  which downloads another package, so keep CLI commands in `sh` blocks.
- "Why BitaKit?" states only numbers from `npm run measure:onboarding` (o200k tokenizer, package
  sources, sample plugins, agent guides) and says how they were measured.

## Runtime diagnostics

`runtime.lifecycle.get()` reports an active `operation` (`start`, `stop`, or `update`)
and its `startedAt` time. Plugin/service entries have `since` timestamps for their current
phase. Compute elapsed time at the observer; Core does not run a diagnostic timer.
`inspectRuntime()` includes those times and cleanup status, without raw errors or values.

| Read                                               | Meaning                                                | Not evidence of                           |
| -------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------- |
| `inventory.live.slots[].count`                     | Attached contributions                                 | Mounted or visible UI                     |
| `mountedOutlets`, `visibleCount`, `renderFailures` | `null`: not observed by Core                           | Zero outlets or errors                    |
| `useSlot(name).diagnostics`                        | This outlet's selected entries and exclusions          | Successful render or on-screen visibility |
| `SlotRenderError` / recovery UI                    | A render failure, attributed to contribution and owner | A failed plugin lifecycle                 |

Outlet diagnostics name initialization, owner unavailability, update pending, payload
validation/failure, key/condition filtering, hidden/missing Actions and binding errors.
They contain identifiers and counts, never payloads or causes. Read them at the real
outlet; a second diagnostic outlet would have different context.

Devtools `Inspector` shows pending work with elapsed seconds. `stalledAfterMs` changes
its advisory threshold (default 10 seconds). Escalation is reporting/investigating the named
hook, then stopping the host process if necessary. A deadline never completes cleanup,
starts an overlapping replacement, cancels a promise or grants access. Static CLI inventory
continues to return `live: null`.

## Development refresh

Framework hosts generate a component-only `bitakit.gen.tsx` and a client-side
`bitakit.gen.config.ts` for configuration/type maps. Normal hosts keep importing
`BitaKitProvider` from `bitakit.gen`. Advanced consumers that previously imported
`createBitaKitConfig` there now import it from `bitakit.gen.config`. Without a framework,
`bitakit.gen.ts` remains the configuration entry. Do not hand-edit generated files.

The watcher writes complete files atomically and regenerates promptly on filesystem renames.
A watch session reuses its audited installed-package graph for local source-only changes;
package metadata, configuration selection, styles and external watched files invalidate it.
The cache contains package discovery results, never application values or a second runtime.

Next development checks cover add/edit/delete, whole-plugin removal and collection leaf removal,
with a preserved document token and page draft. This is bundler Fast Refresh followed by an
awaited composition replacement, not `reconcilePlugins` or arbitrary code hot replacement.
Affected slot/form state can remount during composition replacement; compatible explicit
runtime updates retain Phase 8's owner-specific guarantees. Named components are the supported
React refresh path. Structural provider changes, server code outside the server half,
dependency installation and changes outside a React refresh boundary can require a host
restart/reload. Server-half files swap the server kernel on the next call (its stamp); a helper
they import from outside `server/` needs a restart. Restart the dev
server after changing Node-loaded generator/integration code. No universal HMR promise.

## Shared layouts and extension regions

Shell owns `brand`, `header.start/center/end`, `header.rows`, contextual `header.row.start/end`,
`content.before/after`, `footer`, `drawer.header/body/footer`, `navigation.group.before/after`
and optional `state.content/actions` under the `shell.` prefix. Existing `sidebar.header/footer`,
`sidebar.body`, `app-bar.end` and the Action slots `shell.navigation` and `shell.toolbar` remain explicit contracts.
`ShellSurface` is the shared base for `AppShell.Content` and `AppShell.FullPage`; layout
families are single slots (below). `blank` remains bare. Render children once.

Shell's own frame is configured before anything is replaced. The options `frame` (`navigation`,
`sidebar`, `sidebarSide`, `sidebarCollapse`, `navbar`, `userChoice`) and `auth` (`layout`
`centered` or `split`, `form`) are the app's start values; each `frame` value is the default of
one user-scope setting (`shell.layout`, `shell.sidebar`, `shell.sidebarSide`,
`shell.sidebarCollapse`, `shell.navbar`), so there is still one owner of the confirmed value.
Settings → Layout offers those settings only while Shell's own frame renders `layout.app` and
`frame.userChoice` is not `false`; a replacement that reads them would be a second frame engine.
The split sign-in frame shows the `shell.auth.aside` slot beside the page, otherwise the page's
picture (`auth.pictures` keyed by the last path segment, then `auth.picture`; `useShellAuthPicture()`
and `AppShell.Picture` let other frames show the same; `AppShell.AuthLayout`'s `aside` hands the
panel a look's own content, before the slot; captions and controls over a picture or a video use
frosted glass, `AppShell.PictureCaption` and `glassSurface`, never colors of their own). It is the page's surface and marks the
page `data-auth-surface="flat"` (`flatAuthSurface`): Shell's styles flatten a `Card` of
`@bitakit/ui/components` there, and a sign-in package flattens its own forms with CSS keyed on
the same attribute; never couple Shell to a sign-in package for it. The first `shell.toolbar`
Action is the bar's primary button, the others are outlined; phones show an Action's icon alone.

A frame that replaces `layout.app` composes Shell's parts instead of rebuilding them:
`AppShell.Sidebar` (`variant`, `side`, `collapse`), `.TopBar` (`layout`, `navbar`,
`sidebarSide`), `.Content`, `.Surface`, `.Footer`, `.Drawer`, `.NavigationItem`, and the nodes
the app hands to `<AppShell>` through `.Brand`, `.Account` and `.Header`, plus `.Toolbar` (the
`shell.toolbar` Actions). The look props default to `useShellFrame()`: people's Layout settings
while Shell's own frame renders, the app's `frame` option while a frame replaces it or with
`frame.userChoice: false`, because Settings → Layout then offers no frame settings and a stored
value must not reach a part nobody can change. A prop fixes the look. `useShellFrame()` reads
the frame in effect, `useShellNavigation(slot?)` the
navigation entries with `isActive`, `useShellParts()` the handed nodes. `shellPlaces`
(`packages/shell/src/places.ts`) lists what every frame has to show (`app.slots`, `app.parts`,
`auth.slots`): features never name a frame, so a place a frame leaves out hides what was put
there without an error. A new region that every frame must show is added to `shellPlaces`, to
Shell's own frames and to the README's table in one change; a region only some frames have
(`sidebar.*`, the `header` node) stays out. Frames built differently (a rail, a focus frame, a
cover sign-in, a matching set) are packages of a separate shells repository, built on these
parts and checked against `shellPlaces` there in jsdom and in a browser; do not add such a
frame to Shell, and do not give Shell a frame registry or a preview mode for them.

## Replaceable parts (single slots)

One mechanism replaces UI parts; there is no layout, screen or override registry.

- `policy: 'single'` slots accept candidates from several contributors (the same contributor
  and key twice is still a conflict). Core's pure `selectSingle` decides: `choose` in
  `bitakit.config.ts` (generated into `BitaKitRuntimeConfig.choose`; candidate names
  `<plugin>`, `<plugin>:<key>`, `<key>`), then the app's own contribution, then the only
  candidate; a tie selects none (`ambiguous`), a stale choice `choice-unavailable`.
- `useSlot` applies the selection for single slots after `entryKey`/`when`/Action filters,
  reports `candidates` and `not-selected` exclusions, logs a tie once (console.error, so
  `check-page` sees it), and before startup renders the selected file view (keys equal the
  runtime attachment IDs `<plugin>:view:<index>`, so nothing remounts). It does that only after
  payload validation: a contribution never receives an unchecked payload.
- `PluginSlot` takes `fallback` (rendered with no occupant, and as the error fallback of a
  single slot) and passes `children` to occupants; layouts are occupants that wrap pages.
- Layout files become `pluginLayout(module, family, variant, source)` views; discovery declares
  app-owned `layout.<family>` slots (`layoutSlots`) for families no package metadata, plugin or
  app slot file declares; `validatePluginPages` accepts declared `layout.*` families (plus legacy
  `ui.layouts`). A page's `layout` may be a list in order of preference (`PageLayout`):
  `pageLayout` picks the first of `app`, `blank` or a declared family, `findPluginPage` answers
  that family (`FoundPluginPage.layout` is always one name), and startup stops only when no entry
  exists. Packages use it for pages that join a family only where an app has one (Better Auth
  UI's `['auth', 'app']`); never resolve a list a second way in a renderer. Shell declares `layout.app/auth/error/full-page` and
  `screen.not-found/error/forbidden/loading`; `AppShell` resolves families (and its `layout`
  prop), and the page-state components render screen occupants, falling back to their defaults
  without a runtime. CLI: `add layout <family>[/<variant>] [--plugin]`, `slots` selection,
  doctor "Replaceable parts are decided".
- `bitakit shell` (`packages/cli/src/shell.mjs`) reads and writes `choose` and nothing else:
  `--json` reports `{ part, exists, owner, candidates, renders, reason, choice }` with
  `renders: null` while the owner's default renders. `shell use <name>` takes a candidate, a
  plugin, a variant or an installed package's name; a plugin's or package's name alone means its
  `default` variant and the command names the others. `--all` chooses every part the package
  brings and excludes `--part`; `reset` removes the entry. It uses the same `selectSingle`
  inputs as the runtime (static `ui/slots` and layout files plus installed packages'
  `slotContributions`), so the command, doctor and the rendered page agree; never add a second
  selection rule to a tool.
- Better Auth screens (`screen.sign-in`, ...) belong to bitakit-integrations after a release.

## Data models (`@bitakit/data`)

Decision D11 is amended (10 December 2026): Core still has no database layer, but a plugin may
bring its own tables. `<module>/server/models/*.zmodel` is a file kind without code, like themes:
`describeModule` lists the files as `models`, `bitakit build` copies them to
`dist/server/models/`, and the watcher regenerates on `.zmodel` changes. Core and Discovery know
nothing about ZModel.

Discovery offers one generic hook for it: the discovery entry of a package (`bitakit.discovery`)
may export `generate(context)` beside its default export (the kinds). `generateBitaKit` calls it
after the app's files are written, with `{ root, directory, modules }`; `modules` are the app,
every local plugin folder (switched-off ones too) and every selected plugin package, each with
`id` and `directory`. A step writes only `bitakit.gen.<name>` paths under `directory` (ignored by
git and by the watcher) and returns `{ warnings }` or nothing. An error stops generation.

`@bitakit/data` uses the hook: it checks each model file with the ZModel parser (names unique in
the app, no `datasource`/`plugin`, imports and relations only inside the own module, no access
rule of its own), writes the ruled copies of the model files to `bitakit.gen.data/models/` and
`bitakit.gen.data/schema.zmodel` (imports of those copies, the app's datasource, the policy
plugin and the auth type `BitaKitRequest`), runs `zen generate`, and writes `index.ts` (registers
the schema type on `DataRegister`) and `tables.json`. Nothing is rewritten when the inputs are unchanged (`schema.stamp`).
`bitakit-data migrate` writes migrations into the app's `db/migrations`, keeps
`db/tables.lock.json` and refuses removals unless `--allow-removal` is given. The app builds the
client in one service file (`defineDatabase`), which provides the `data.database` contract.
`@bitakit/server-settings` is the first plugin with tables (`UserSetting`, `OrganizationSetting`);
`apps/data-preview` runs it.

Whose rows a table holds (10 December 2026): a model says it in one line, `@@owner(<field>)` or
`@@person(<field>)` (both allowed; none = shared by the whole app). These are not ZenStack
attributes: `readModels` reads them from the parse tree, and `ruledModels` replaces each with a
`@@meta('bitakit.owner' | 'bitakit.person', '<field>')` note, appends
`@default(auth().ownerId | auth().userId)` to the field and puts `@@allow('all', …)` plus
`@@allow('post-update', …)` before the model's closing brace. Every edit stays on its own line, so
a message of the database tool about a copy points at the right line of the model file
(`generateData` maps the copy's path back). A third line, `@@server` (no field, stands alone), is
for rows no request may reach (sessions, password hashes, keys): `ruledModels` writes
`@@meta('bitakit.server', 'true')` and `@@deny('all', true)`, so the request's database finds and
creates nothing and only `.trusted` holds the table; a table that points at a `@@server` table
must carry the line too. One table holds one kind of holder: a table whose
rows are partly a person's and partly an owner's is two tables (Server Settings was split for
that), because an app may place tables by owner. A model that holds a foreign key to a model with
a line must carry the same line, and a model with `@@owner` points only at models with `@@owner`:
KnightCMS keeps a workspace's rows in that workspace's own PostgreSQL schema, behind its own
login, where a relation to a shared table cannot follow. For the same reason a plugin should keep
one transaction to rows of one kind of holder (KnightCMS refuses a transaction that holds an
owner's rows together with other rows) and should not rely on the query builder of the request's
database (KnightCMS does not offer it there). The contract value is `DataAccess`: `as(ctx)` (policy client
with `$setAuth({ userId, ownerId })`), `trusted` (no rules), `removeOwner` / `removePerson`
(`rowTables(schema)` reads the notes; models that point at others are removed first). An app with
its own schema passes `ruledModels` how its auth type names the two ids, per table, and builds the
contract value with `dataAccess`. Not done: a composite key that would stop a row from pointing
at another owner's row, a warning when a table's line changes while it holds rows, and rules
beyond the two lines.

Relations (agreed 10 December 2026): inside one plugin real relations; to the owner of a row
(person, organization, an app's own grouping) a plain id field, never a relation; to a table of
another plugin or of the app a plain id field, the two meeting through services and events.
`readModels` stops on a field whose type its own model files do not declare, and on a use of
another file of the same folder without `import "./<file>"` (ZModel resolves names through
imports only).

An app with its own ZenStack schema (KnightCMS: content types, published copies, three databases,
access rules) keeps its generator and uses the library half only (`@bitakit/data/generate`:
`collectModels`, `readModels`, `ruledModels`, `writeModels`, `modelImports`, `removals`), with the
generation step switched
off (`packages: { '@bitakit/data': false }`) and its own client provided under the `database`
contract. Do not move such an app's schema logic into this package.

Rules when changing it:

- Every file reachable from a package's `exports` is style-audited, and the audit rejects a
  computed `import()`. `project.mjs` imports the app's Discovery by path, so it is reached from
  the bin only; keep it out of `exports`.
- Models stay in the schema while the module is in the build, also when the plugin is switched
  off: switching off never drops data. A package excluded in `bitakit.config.ts` leaves the
  schema; the removal guard then stops the migration.
- A package's operations reach the browser only when the app lists them in `server.publish`. A
  plugin whose browser half calls its own operations checks `Object.hasOwn(remote, '<id>')` and
  falls back, as Marketplace and Server Settings do.
- SQLite is covered by tests in every run. PostgreSQL is covered by the same scenarios when
  `BITAKIT_DATA_POSTGRES_URL` names a server (a throwaway container; each run creates and drops
  its own database): `packages/data/tests/migrate.test.mjs` and
  `packages/server-settings/tests/store.test.mjs`. Verified on PostgreSQL 17 on 10 December 2026.
  MySQL is not verified.
- Removing a table or column that still holds data makes the database tool ask a person, so
  `--allow-removal` then needs a terminal; without one nothing is written and `migrate` says why.

## Secrets at rest (`@bitakit/secrets`)

A plugin that stores a value it must never show again (a token, an SMTP password, a signing
secret) seals it with the app's secret box: `getService(services, secrets).seal(value, context)`
and `.open(sealed, context)`, where `context` names the row. The package is plain code plus one
contract (`secrets.box`), in the same shape as the database:

- The app provides the box with one server service, `src/server/services/secrets.ts`:
  `export default defineSecrets()`. The key is `BITAKIT_SECRETS_KEY` (never config: config reaches
  the browser). Without a key the server refuses to start and names the variable; only a dev server
  makes one, once, in `.data/secrets-key`, like the preset's sign-in key. Packages that need the box
  ship the file in their `template/`.
- An app that sealed values before it used the package passes the two fixed texts its key was
  derived with (`labels`), or provides the contract itself with `createSecretBox(secret, labels)`.
  KnightCMS does the second; `packages/secrets/tests/box.test.mjs` holds a value its old code
  sealed and must keep opening it.
- The package has no plugin manifest and is not discovered: nothing runs unless the app adds the
  service. A plugin that can work without sealing asks with `findService`.
- Not built: opening with an older key after the key changed. Today another key means every
  stored value is entered again.

## Work that must not be lost (`@bitakit/jobs`)

Follow-up work of a change that has to happen even if the server stops in between (send the
email, call the webhook, make the image sizes) is a job, never a fire-and-forget promise and
never a table of the plugin's own with its own retry loop:

- A job is a file: `server/contributions/jobs/<name>.ts`, `defineJob({ input?, retry?, execute })`,
  named `<plugin>.<file>`. It is added in the transaction of the change:
  `getService(services, jobs).add(tx, 'notes.remind', { noteId })`, then `void queue.kick()` after
  the commit.
- The package owns the table `Job` and everything around a try: a lease, the growing wait between
  tries, dead jobs, lanes (one slow target only delays itself), take-over after a crash, cleanup.
  A job may run more than once; `job.id` stays the same for every try.
- A job belongs to an owner (`@@owner`) and has no request: read with `database.trusted` and
  `job.owner`.
- Work that starts by the clock stays with `@bitakit/scheduler`; a scheduled task may add jobs.
- An app that keeps its owners' rows in several places switches the plugin's timer off
  (`configOverrides: { jobs: { timer: false } }`) and calls `queue.drain()` in each place.
  KnightCMS does this, once per workspace schema.
- Not built: a record table for "something happened" (planned with the audit log), a heartbeat
  for long jobs, a screen for dead jobs. MySQL is not verified.

`packages/jobs/AGENTS.md` is the full guide; `apps/data-preview/src/plugins/reminders` is the
smallest working example.

## Presets (`create-app --preset`)

- A Marketplace starter is a complete app. For upgrades compare the two pinned releases and the local app with `--starter <id>@<target> --compare-from <base> --json`. Compare only changed upstream files. Verify both archives, avoid local links, and never run their code or install into an existing directory. Test missing files, local changes, setup names and digest errors.

A preset is a ready set of plugins a new app starts from by name: `npx @bitakit/create-app my-app
--preset saas`. It is a template (`bitakit.template.json` plus files) that ships with the
generator in `packages/create-app/presets/<name>/`; there is no second mechanism (the code is the
CLI's `template.mjs`, which a package's `template/` uses too).

- `saas`: Shell, sign-in (Better Auth; accounts in `.data/auth.db`, which Better Auth creates
  itself), organizations and roles (`src/roles.ts`), the request context, the app's database
  (`@bitakit/data`), server-kept settings, jobs. In development it needs no set-up; a deployed app
  sets `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`.
- Combine `--preset saas` and `--with` to preview the base and optional features. The plan shows
  before anything is created what the setup opens for each item and who may use it
  (`describeGrants`, the same sentence as in the closing message). Dry runs include template dependencies and next steps,
  marketplace skill names, missing plugins and the steps left to a person. The setup after the install adds the items' operations to the one
  `server.publish` array and their permissions to owner and admin; both files stay the app's
  own choice afterwards. Run migrations after composition.
- Verify standalone app generation outside the framework checkout. Node resolves optional peers
  through ancestor workspaces. In a nested Email Designer fixture this found the workspace's
  Canvas and a second Core, causing incompatible plugin types. Inspect package origins with
  `bitakit info --json`. If the app deliberately omits Canvas, `packages: { '@bitakit/canvas': false }`
  in `bitakit.config.ts` excludes that peer. For a Canvas app install it in the app itself.
  Regenerate discovery, run typecheck and Doctor, then build. Never edit generated imports.
- The SaaS root renders its generated provider through `src/components/providers.tsx`. Both
  `init` (including `--update-agent-files`) and Doctor must follow that rendered wrapper.
  An extra provider inserted by init disconnects descendants from the configured plugins.
  Confirm the layout stays unchanged and the two skill folders receive package skills.
- Keep the preset's native Better Auth browser navigation across authentication. Overriding it
  with a Next.js client transition could route a successful sign-in or sign-up straight back to
  login while the session atom still held the earlier signed-out result. Test a production
  build with delayed session reads as well as local development. Ordinary app navigation stays
  with Next.js. Keep the preset provider file and data-preview copy identical.
- For a local-only run use `bitakit doctor --offline --json`. A skipped registry check is distinct from an unavailable lookup. Next.js section catch-all pages such as settings/[[...section]] accept their own links. Neither a root plugin catch-all nor an API catch-all proves that a navigation link is valid.
- Doctor uses active packages' `dist/plugin.provides.json` for page and link checks, including
  dynamic routes via Core's `findPluginPage`. Catalog entries, unselected copies and plugins with
  `pages: false` supply no startup pages. Missing or unusable records leave their pages unknown. Never load client code
  to fill the gap.
- Doctor uses Discovery's static `describeDefinitions` for component slots on disabled
  source plugins. An inactive target needs no declaration in the active app. Unknown,
  ambiguous and incompatible targets still warn. Inspection uses the literal `slot` of a
  default `{ component, slot }` export where present, matching Core's `pluginSlot`.
  Do not execute disabled source.
- Better Auth UI composes its plugin by hand. Keep its `dist/plugin.slots.json` derived from
  `authScreens` and its `SlotMap` augmentation reachable from the built plugin declaration.
  Test the packed integration, including `SlotProps<'screen.sign-in'>` and `screen.sign-up`
  in an app plugin with no private imports. Each replacement receives `payload.path`.
  Resolve auth slot IDs and terms by the provider's stable view keys. A custom sign-in segment
  such as `login` must still target `screen.sign-in` with the configured segment in the payload.
  Wait for runtime readiness before mounting the fallback. Native recovery and challenge
  screens can read session storage or redirect before a pending replacement is available.
  Use the shared workspace fixture in bitakit-integrations to test both installed adapters
  separately from provider-specific credential forms.
  Use `layout.auth` for the surrounding frame and native provider forms for the configured
  flow. The browser's auth surface never supplies trusted server identity.
- The test app `apps/data-preview` is the preset plus demo plugins and uses its files unchanged:
  `node scripts/check-preset.mjs` (part of `npm test`) fails when the two differ. Change both
  sides together and prove the change in the test app's browser.
- The apps of this repository stay on the 0.2 line of `@bitakit/better-auth` and
  `@bitakit/better-auth-ui`: from 0.3 on they name `@bitakit/organizations` and `@bitakit/email`
  as optional peers, and npm (10 and 11) then drops those two workspace packages from the
  install. Never raise the apps' ranges before that is solved in the integration packages; a
  broken install shows as missing links in `node_modules/@bitakit`. The preset names the current
  line, so a change to it is also proven in a freshly generated app (`scripts/pack-packages.mjs`,
  `npm pack` of the two sign-in packages, `create-app --preset saas --packages-dir`).
- A preset's `@bitakit/*` ranges follow the generator's release line (`packageRange`); a test
  keeps them equal.
- When a part becomes a plugin of its own (sign-in set-up, mail, API keys), the preset installs
  the plugin and loses the hand-written file it replaces. A preset never holds logic a plugin
  should own.
- `scripts/pack-packages.mjs` packs every package for an isolated run
  (`create-app --packages-dir`); a new package must be added to its list in dependency order.

## Package agent guides

Every published package ships `AGENTS.md` (listed in `files`): a guide for agents that use the
package in an app (IDs, extension and replacement points, rules, a minimal example). It opens
with a note that changing the package follows the repository's own rules, because nested
AGENTS.md files also reach agents working inside the package. Update it with the package's
public contract; the app skill and the generated app rules point agents to
`node_modules/@bitakit/<name>/AGENTS.md`, and explain how app plugins maintain local guides.

`bitakit add plugin` writes `AGENTS.md` and a `CLAUDE.md` importing it in the new plugin's
folder, including `--example` and `--minimal`. Generate the guide from the actual starter
files and IDs; do not promise services, pages or placements absent from that variant.
The plugin owns its purpose, public contracts, extension points, constraints and checks in
that local guide. Read it before changes and update it with the code. Other plugins keep
their own details; general skills and app rules hold shared conventions only. These local
guides are editable plugin documentation, outside the app-root `init --update-agent-files`
refresh. Standalone plugin packages already write their own root guide and Claude import.

Use `AppShell.HeaderRow` with a unique row ID, `AppShell.NavigationGroup` with an explicit Action
slot, and `AppShell.Drawer` with a unique drawer ID. Contributions filter rowId/groupId/drawerId
through `when`; omitting it intentionally selects all occurrences. Radix Sheet retains focus
and modality; side is logical start/end, with explicit/inherited Radix direction.

`PageState`/error helpers accept `content` for composition and optional `surfaceId` for keyed
message/list recovery regions. Core is never required for host-owned fallback/retry. Optional
regions are guarded against missing/stopped runtimes and client render failures. This does not
catch SSR or arbitrary asynchronous errors. Essential recovery stays outside failing plugins.

App Preferences additionally owns `navigation.header`, `navigation.group.before/after` with
`groupId`, and `page.header/before/footer` with `pageId`. Page regions remain inside the existing
page access boundary. Navigation-shell regions are not protected by an individual page boundary.
No second Settings catalog, store, route registry or layout engine is introduced.

Progressive examples and the full region table: `apps/docs/content/docs/reference/layouts.mdx`.

Hand-composed Shell/Preferences packages derive `foundation.slots.json` during their build,
using the same static `describeDefinitions` parser and sidecar contract as `bitakit build`.
Do not maintain a second list of region IDs or import client entries during discovery.
The ordinary package build must run before packed-consumer inspection/Doctor.
Mobile Sidebar uses one Radix Sheet root around its trigger and content; preserve that relation
so Escape restores focus and `aria-expanded` follows the actual open state.

## Compatible identifier references and integration ownership

Preserve registered spellings and exact-match lookup, including historical case-only names.
Additional case-insensitive resolution must be unambiguous; never silently merge registrations,
rewrite stored keys/paths, or weaken generated input/result checks. Keep actual file paths,
URLs, JavaScript method names and namespace property typings unchanged. Undeclared event
strings remain open-bus names; typed public event contracts require declarations.

The runtime supplies the contributing owner's config/events/settings to integration installers.
`ContributionInstallerContext` describes that full view; the callback contract keeps the additions
optional through `ContributionContext` so legacy manual invocations remain valid. Reuse `expandContributions` for integration kinds rather than writing
another record/path expansion. Domain-specific APIs, source adapters and lifecycle details
belong in the owning package/plugin AGENTS.md; shared guides only state framework contracts.

Service observers correlate calls with runtime-local `callId`, epoch `startedAt` and settlement
`durationMs`. They observe promises without replacing them or awaiting logging. A service's
internal self-call bypasses its decorated container method; test real producers that promise
public interception. No automatic persistence or durable observer guarantee is implied.

Shell's `shell.contentWidth` uses the existing appearance declaration and root attribute
projection; `contained` preserves the existing surface and `full` removes its maximum width.
App Preferences category disclosure uses Radix Collapsible with the existing SidebarGroupLabel.
Groups are independent and initially open; query changes reveal matching groups again. Neither
feature introduces another settings store, catalog, or host integration.

## Provider-owned authoring and package parity

- Keep domain templates in their owner's discovery hook. Extend a contribution kind with
  scaffold (command, description, source, optional plugin, extension and companions).
  Inspect trusted projects with `bitakit add --list --json`. A short name is a convenience.
  Resolve ambiguity with `bitakit add extension <kind> <target>`. No CLI domain registry.
- Reproduce package behavior through the packed entry. The CLI once compiled client files
  without importing them. Use Discovery's contributions and server.contributions from the
  same validated kinds. Shared definitions reach both. Test an unknown third-party kind,
  server and browser isolation and actual behavior, including the server renderer.
- Run `bitakit test --json` on trusted local code. It runs project scripts and checks a
  package with the installed peers. Verify a fresh independent installation too. Use
  `--marketplace` for offline readiness and `--shots` to capture configured scenes. Treat
  skipped scripts separately. A passing listing preview is no proof of package behavior.
- Keep catalog extensions descriptive. Only trusted, installed provider hooks generate
  source. Public search and planning use the existing catalog. Keep organization permissions,
  release and submission explicit. Served Marketplace pages use the single
  `marketplace.signed-out` slot for signed-out sessions and UNAUTHORIZED responses.
  Preserve public browsing and distinguish permission errors.
