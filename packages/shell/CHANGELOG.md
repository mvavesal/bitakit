# @bitakit/shell

## 0.3.10

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.
- Updated dependencies [f2b7da4]
  - @bitakit/core@0.3.12

## 0.3.9

### Patch Changes

- cef1c4c: Looks come from the shared parts only. `PromptBox` is an `InputGroup` with the new
  `InputGroupTextarea`, so its corners, border, focus ring and sizes are the theme's field look. An
  `Item` rendered as a button reacts on hover like one rendered as a link. `ReplyText` draws tables
  with `Table` and inline code without a size of its own; `CodeBlock`'s Copy is a plain ghost button.
  The assistant's welcome, starter questions, messages, steps, approval card and history are `Empty`,
  `Item`, `StatusChip` and `Card`. The AI and AI credits pages drop their own frames and heights.

  `@bitakit/shell`: what the app puts into the sidebar's header and footer (the brand, the account
  menu) is never wider than the sidebar, so a long organization name or email ends in "…" instead of
  running out of the frame.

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

## 0.3.8

### Patch Changes

- 9e8b6ed: READMEs link to the public handbook and source instead of repository paths, so the links work on npm and the marketplace.

## 0.3.7

### Patch Changes

- 808a60e: Settings → Themes offers themes that plugins ship (`themes/<id>.json` of an app plugin or an installed plugin package) beside the app's themes, with the source "Plugin" and the key `plugin:<plugin id>:<id>`, so two plugins may use the same id. The new option `pluginThemes` carries them by plugin ID; discovery fills it. An offered theme is never selected by itself. `themeCatalog` takes `plugin` themes by plugin ID, and `themeKey` takes the plugin for that source.

## 0.3.6

### Patch Changes

- 12238fa: Shell's split sign-in frame shows a picture from the options (`auth.picture`, or `auth.pictures` per page, with an optional title and text on frosted glass over it) when nothing fills the `shell.auth.aside` slot, sits the picture inside the page's margin with the theme's surface radius, and shows the sign-in form flat (`data-auth-surface="flat"`). Other frames show the same picture with `useShellAuthPicture()` and `AppShell.Picture`, and a sign-in look hands the panel its own content with `AppShell.AuthLayout`'s `aside`; `AppShell.PictureCaption` and `glassSurface` put a caption or a control on frosted glass over a video or a picture. The first toolbar Action is the bar's primary button, the others are outlined, and phones show an Action's icon alone so the bar keeps to one line.

## 0.3.5

### Patch Changes

- c6b0819: The package ships `dist/plugin.permissions.json`, so a marketplace shows that it adds no
  permissions and has no server operations.

## 0.3.4

### Patch Changes

- e2e050e: The frame can be set up before anything is replaced. New options: `frame` (`navigation`, `sidebar` as
  `inset`, `floating` or `classic`, `sidebarSide`, `sidebarCollapse` as `hidden` or `icons`, `navbar` as
  `inline`, `stacked` or `centered`, `userChoice`) and `auth` (`layout` as `centered` or `split`, `form`). Each
  `frame` value is the default of a setting people change under Settings → Layout (new: `shell.sidebar`,
  `shell.sidebarSide`, `shell.sidebarCollapse`, `shell.navbar`); `userChoice: false` keeps the frame as the
  app configured it. The split sign-in frame shows the new slot `shell.auth.aside` beside the page.

  For a frame an app or a package writes itself (`layout.app`): `AppShell.Sidebar` and `AppShell.TopBar` take
  their look as props (by default the app's `frame` option, since people choose no frame settings there); the new
  parts `AppShell.Brand`, `AppShell.Account` and `AppShell.Header` show what the app handed to `<AppShell>`,
  which a replaced frame lost until now, and `AppShell.Toolbar` the `shell.toolbar` Actions; the new
  hooks `useShellFrame()`, `useShellNavigation()` and `useShellParts()` read the frame in effect, the
  navigation entries and those nodes; and `shellPlaces` lists the places every frame has to show. Settings →
  Layout no longer offers the settings of Shell's own frame while another frame renders.

  An app that sets none of the options looks as before.

- Updated dependencies [6b6e77b]
- Updated dependencies [6b6e77b]
  - @bitakit/core@0.3.8
  - @bitakit/ui@0.3.5

## 0.3.3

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

- 4039515: The navbar layout's top bar keeps every control visible and clickable at phone widths: when the
  search trigger, toolbar or account menu do not fit beside the menu button and brand, they move to
  their own line instead of covering them. From 768 px the links now actually scroll sideways when
  they do not fit, instead of widening the page.
- Updated dependencies [8187dde]
- Updated dependencies [4039515]
- Updated dependencies [1314217]
- Updated dependencies [dbc80fe]
- Updated dependencies [d63f96c]
- Updated dependencies [d985347]
  - @bitakit/core@0.3.7
  - @bitakit/ui@0.3.4

## 0.3.2

### Patch Changes

- 4de4207: Add the BitaKit package preview card to each package README.
- Updated dependencies [4de4207]
  - @bitakit/core@0.3.5
  - @bitakit/ui@0.3.2

## 0.3.1

### Patch Changes

- b4bf632: The navbar layout's app bar stays on one row: from 768 px the links follow the brand, never wrap and scroll sideways when they do not fit; below 768 px a menu button opens the same links in the Shell drawer.
- Updated dependencies [95f6c6e]
- Updated dependencies [a29bb47]
- Updated dependencies [28e697b]
  - @bitakit/core@0.3.1
  - @bitakit/ui@0.3.1

## 0.3.0

### Minor Changes

- df00bdd: Start the 0.3 release line: roles and permissions as configuration.

  Plugins declare the resources and operations they own in `permissions.ts` (`definePermissions`); the app declares its base roles once in `src/roles.ts` (`defineRoles`, with `standard`, `label`, `description`, `grants` and the `customRoles` option). Discovery collects both, types role grants against the discovered catalog (`PermissionMap`, `RoleMap`) and, like the runtime start, rejects a resource declared twice, grants of unknown resources or operations, a standard role extended twice and roles outside the app. Core only owns this vocabulary; the authorization provider translates it and decides every check. `@bitakit/organizations` gets the provider-independent role contract: backends report the organization's roles (base and custom, with permissions for presentation) and the viewer's permissions; invitations and role changes take role IDs; custom roles and the invitation domain policy are optional backend capabilities, and `normalizeInvitationDomain` is the one domain check that settings screens and providers share. The service offers assignable roles for choices only; the provider enforces every rule on the server.

### Patch Changes

- Updated dependencies [df00bdd]
  - @bitakit/core@0.3.0
  - @bitakit/ui@0.3.0

## 0.2.11

### Patch Changes

- 4edc835: Add a persisted content width choice to Layout settings, preserving the centered container by default.
  Allow settings navigation categories to collapse independently with accessible standard triggers.

## 0.2.10

### Patch Changes

- 32adc9f: Use Reicon CardSearch for Quick Search, Setting4 for App Preferences and Window for Shell plugin metadata.
- c84b956: Remove bundled package cover artwork and its package metadata and exports.
- Updated dependencies [3917b35]
- Updated dependencies [c84b956]
  - @bitakit/core@0.2.9
  - @bitakit/ui@0.2.10

## 0.2.9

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

## 0.2.8

### Patch Changes

- 9e26994: Add `--selected` and `--selected-border` theme tokens for one selected state (the muted surface with a primary-tinted edge by default); `FieldLabel` choice cards use them, and select triggers get the same round corners as text inputs. Shell's theme defaults and bundled themes define both tokens.
- Updated dependencies [9e26994]
- Updated dependencies [9e26994]
- Updated dependencies [9e26994]
- Updated dependencies [9e26994]
- Updated dependencies [9e26994]
- Updated dependencies [9e26994]
  - @bitakit/core@0.2.7
  - @bitakit/ui@0.2.8

## 0.2.7

### Patch Changes

- 2308d05: Themes live at `/settings/theme` and Layout at `/settings/layout` (were `/settings/shell` and `/settings/shell/layout`). The theme select spans the row with the theme tools (customize, import, download, reset to default) below it as one icon toolbar with tooltips; long theme names are shortened while their source stays visible, and the menu matches the select's width.

## 0.2.6

### Patch Changes

- 4ccdd11: Ship a `CLAUDE.md` beside the package's `AGENTS.md`. It only imports `AGENTS.md`, so Claude Code
  reads the same complete guide as other coding agents.
- 8f99932: Declare HeroUI's peer dependencies (`react-aria`, `react-aria-components`, `@react-aria/utils`,
  `@react-aria/ssr`, `@internationalized/date`) as Shell dependencies, so apps installed with
  Yarn, which does not install peers, build. npm and pnpm resolve the same versions as before.
- Updated dependencies [4ccdd11]
  - @bitakit/core@0.2.6
  - @bitakit/ui@0.2.7

## 0.2.5

### Patch Changes

- b3a686f: Every package ships an `AGENTS.md`: a guide for coding agents that use the package in an app,
  with what it provides, how to extend or replace it, its rules and a minimal example. The app
  development skill points agents to `node_modules/@bitakit/<name>/AGENTS.md`.
- 4e5ef15: Layouts and screens are replaceable parts. Shell declares `layout.app` (the whole frame),
  `layout.auth` (new default: a centered column with the brand), `layout.error`, `layout.full-page`
  and the screens `screen.not-found`, `screen.error` (payload `{ reset }`), `screen.forbidden` and
  `screen.loading`. A file in the app or a plugin replaces a default: `src/layouts/auth.tsx`,
  `ui/slots/screen.not-found.tsx`. `AppShell` gains a `layout` prop for framework files, and
  `ShellAuthLayout`/`ShellErrorLayout` (`AppShell.AuthLayout`/`.ErrorLayout`) are exported.
- ddd1daa: Themes can be shared as JSON files. The Themes page has **Download theme** and **Import theme**
  buttons: a download saves the theme shown in the preview as `<name>.theme.json`, and an import
  opens the file as an unsaved personal copy with a new ID that **Save copy and apply** saves.
  Imported files may set only known theme tokens, and values that load resources (`url()`, image
  functions) or contain CSS escapes, `;`, braces, `<`, `>` or `@` are rejected. New exports:
  `parseThemeFile`, `stringifyThemeFile`, `themeFileSchema`, `themeFileSchemaUrl`, and the JSON
  Schema at `@bitakit/shell/theme.schema.json` that downloaded files reference in `$schema`.
  Source themes (`src/themes/*.json`, the `themes` option) accept and ignore `$schema`, so a
  downloaded file can be copied into the app unchanged.
- Updated dependencies [03439c7]
- Updated dependencies [b3a686f]
- Updated dependencies [4e5ef15]
- Updated dependencies [4e5ef15]
  - @bitakit/ui@0.2.6
  - @bitakit/core@0.2.5

## 0.2.4

### Patch Changes

- 39b4895: Distinguish the app's inherited default appearance from the explicit BitaKit palette. Preview app CSS colors accurately and preserve Reset's return to the app default.

## 0.2.3

### Patch Changes

- 982ac8c: Bundle Warm Sand, Soft Rose, Calm Sage, High Contrast and Slate Flat as optional themes in
  Appearance. Each includes light and dark palettes and reuses the central color, corner and
  depth tokens. Keep BitaKit Default selected initially and retain the existing personal-copy flow.

  Split Appearance into Themes and Layout settings pages, preserving the existing Themes URL
  and the shared settings values.

  Add Ocean Blue, Golden Amber and Forest Green with the default raised finish. Show selected
  themes and draft changes in a responsive live preview, add visual choice samples, and keep
  the color picker open when interacting with its portaled sliders.

  Use the shared RadioGroup primitives and standard settings choice cards for corner radius,
  surface shadow and button finish, matching the existing color scheme controls.

  Include interactive checkbox and radio samples in the live preview, backed by the standard
  shared primitives. Reset inherited effect tokens so raised previews also work while a flat
  theme is active.

  Slightly soften the standard checkbox corners through the shared radius token.

- Updated dependencies [982ac8c]
  - @bitakit/ui@0.2.5
