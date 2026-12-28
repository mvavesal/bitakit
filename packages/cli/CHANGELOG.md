# @bitakit/cli

## 0.3.22

### Patch Changes

- 7219248: The app development skill's references say how settings and slot payloads behave since this release. A setting shows its new value from the moment it is set, so a control that should stay usable while a write is on its way binds `disabled` to `!ready || !writable`. A slot's payload schema that answers at once keeps the contributions mounted while the payload changes.
- Updated dependencies [079f607]
- Updated dependencies [a2ee34d]
- Updated dependencies [b07d4bc]
  - @bitakit/core@0.3.14

## 0.3.21

### Patch Changes

- 5fa1e3e: The app skill sends every package search to the marketplace and lists all catalog tools, as the marketplace package's guide now does. The publishing guide says which publisher must be chosen before a terminal sign-in is confirmed, and how a page draft is submitted and shown.
- Updated dependencies [5fa1e3e]
  - @bitakit/marketplace-format@0.3.6

## 0.3.20

### Patch Changes

- 768b5bf: New command `npx bitakit setup <package>`: writes what an installed plugin package, and the plugin packages it brings, need from the app. It publishes their operations in `bitakit.config.ts`, grants their permissions to owner and admin in `src/roles.ts` (an admin only reads what has both `read` and `manage`) and adds the files of their `template/` folder. It only adds; what the app has stays as it is. `bitakit build` checks a package's `template/` folder and warns while `files` does not ship it.
- Updated dependencies [768b5bf]
  - @bitakit/marketplace-format@0.3.5

## 0.3.19

### Patch Changes

- c74d452: Compare two verified Marketplace starter releases with a local app using --compare-from. Show changed paths, local conflicts and new configuration names in text or JSON. Include the upgrade workflow in the app development skill. Doctor supports local checks with --offline and recognizes links under a scoped Next.js page catch-all.

## 0.3.18

### Patch Changes

- c4885b1: Preserve client, server and shared contributions in packed plugins. Discover provider-owned generators through bitakit add --list, check local packages with bitakit test, and search or plan from the CLI. Publish extension metadata for people and agents. Add Email Designer templates, shared blocks and brand styles and Workflows step and trigger examples. Offer a replaceable sign-in prompt on protected Marketplace routes after sign-out or session expiry. Give listing descriptions the full column and show an icon for every skill and extension.
- Updated dependencies [c4885b1]
  - @bitakit/discovery@0.3.12
  - @bitakit/marketplace-format@0.3.4

## 0.3.17

### Patch Changes

- 5459d06: Guide app-building agents through ordered package selection, dependencies, setup and verification with Email Studio, workflows, CRM and KnightCMS examples. Report known disabled component slot owners as inactive in Doctor. Use explicit component slot targets in inspection and package records.
- Updated dependencies [5459d06]
  - @bitakit/discovery@0.3.11

## 0.3.16

### Patch Changes

- a309d0b: Show included packages, advertised agent skills and remaining setup and permission choices when previewing a SaaS app. Preserve an existing provider wrapper during agent skill refresh and check navigation against installed plugin pages. Keep native authentication navigation in the SaaS preset so successful sign-in and registration open a fresh session. Honor the generator's minimum CLI version and explain how to combine marketplace features with the SaaS preset.

## 0.3.15

### Patch Changes

- f922f0d: Expose verified agent skills in marketplace listings and bundle skills for workflows, email design and billing. Filter files independently of installation, preserve complete previews, and show actual installed versions, prerequisites and availability.
- Updated dependencies [f922f0d]
  - @bitakit/marketplace-format@0.3.3

## 0.3.14

### Patch Changes

- c4f3aa1: `bitakit build`: each half of a plugin names only the dependencies that have that half. A plugin that depends on a browser-only plugin (the email designer on Property inspector) no longer stops the app's server from starting.
- Updated dependencies [00ba42b]
  - @bitakit/core@0.3.13

## 0.3.13

### Patch Changes

- 16c6d22: `bitakit build` puts a package's files of server kinds into its server half: a package now
  brings a job, a notification topic or an audit event as a file
  (`server/contributions/<kind>/<name>.ts`), for its own kinds and those of the packages it
  depends on. Before, such a file in a package was built but never registered.
- Updated dependencies [5296324]
- Updated dependencies [49fcc49]
- Updated dependencies [2443a26]
- Updated dependencies [16c6d22]
  - @bitakit/core@0.3.10
  - @bitakit/discovery@0.3.8

## 0.3.12

### Patch Changes

- ed0f617: Three commands build an item's marketplace page. `bitakit marketplace init` writes the page skeleton (`marketplace/listing.json`, `README.md` from the page outline with generated tables, `shots.json`), both agent skills and the marketplace's MCP config. `bitakit marketplace shots` takes the pictures of `marketplace/shots.json` at the standard sizes (phone, tablet, laptop, large; light and dark) from the playground or `--url`, with `--scene`, `--only`, `--sheet` and `--json`. `bitakit marketplace check` lists what the page still lacks by name with the fix (`--json`, exit 0 when ready), and `bitakit publish --dry-run` carries the same list. `bitakit build` also writes `dist/plugin.provides.json` (pages, Actions, services, settings, configs, slots, events, server operations). The new skill `bitakit-plugin-publishing` ships with the CLI. The starter rules now come from `@bitakit/marketplace-format`.
- 8689eba: The package exports the code behind `bitakit shell use` (`candidateName`, `plannedParts`, `chooseCandidate`, `framePart`), so `create-app --with` chooses a marketplace item's layout the same way. The `bitakit-app-development` skill's `references/create-app.md` describes `--with`.
- 7610f8d: `create-app <directory> --plugin theme` and `--plugin skill` start a plugin package that ships only a theme (`src/themes/<id>.json`, with the playground that offers it under Settings → Themes) or only an agent skill (`src/skills/<id>/SKILL.md`, without a playground), named like the plugin ID and without the sample feature, so its marketplace page is a Theme's or a Skill's from the start. `--plugin` alone still starts a feature package, and the first question of an interactive run offers all three. `@bitakit/cli` exports `themeFile` and `skillFile`, the starter files of `bitakit add theme` and `bitakit add skill`; the publishing skill names the two starts.
- c84d957: Plugin packages and app plugins ship agent skills in `skills/<name>/SKILL.md` (the Agent Skills format: frontmatter `name`, equal to the folder, and `description`). `bitakit add skill <name>` writes a starter skill (`--plugin <id>` in an app). `bitakit build` checks each skill, copies it to `dist/skills/<name>/` and lists it (name and description) in `dist/plugin.provides.json`; a package with skills and nothing else is the new page sort `skill`, which `marketplace init`, `shots` and `check` accept (no pictures required). `bitakit init` copies the skills of the app's installed packages and enabled plugins into `.agents/skills/` and `.claude/skills/` with the same stamp as BitaKit's own skill, now including its source; `--update-agent-files` updates unedited copies of the same source and keeps edited ones, and two sources that ship one skill name install neither. `writePackageSkills(root, { update })` is exported for app generators.
- 808a60e: `bitakit add theme <id>` writes a starter theme (`$schema`, id, name and paired light and dark colors): `src/themes/<id>.json` in an app, a plugin's `themes/<id>.json` with `--plugin`, or `src/themes/<id>.json` in a plugin package. `bitakit build` copies a package's themes to `dist/themes/` and lists them (id and name) in `dist/plugin.provides.json`; a broken theme file fails the build with its name, and a package with nothing to compile (only themes) still gets its `dist/plugin.js`. A package with themes and no page is the new page sort `theme`: `marketplace init` writes one scene per theme that opens Settings → Themes and chooses it, `shots` photographs it on a laptop and a phone in light and dark, and `check` accepts the sort.
- Updated dependencies [7610f8d]
- Updated dependencies [ed0f617]
- Updated dependencies [c84d957]
- Updated dependencies [c84d957]
- Updated dependencies [808a60e]
- Updated dependencies [808a60e]
  - @bitakit/marketplace-format@0.3.1
  - @bitakit/discovery@0.3.7

## 0.3.11

### Patch Changes

- 12238fa: Shell's split sign-in frame shows a picture from the options (`auth.picture`, or `auth.pictures` per page, with an optional title and text on frosted glass over it) when nothing fills the `shell.auth.aside` slot, sits the picture inside the page's margin with the theme's surface radius, and shows the sign-in form flat (`data-auth-surface="flat"`). Other frames show the same picture with `useShellAuthPicture()` and `AppShell.Picture`, and a sign-in look hands the panel its own content with `AppShell.AuthLayout`'s `aside`; `AppShell.PictureCaption` and `glassSurface` put a caption or a control on frosted glass over a video or a picture. The first toolbar Action is the bar's primary button, the others are outlined, and phones show an Action's icon alone so the bar keeps to one line.

## 0.3.10

### Patch Changes

- c6b0819: The app skill tells agents to look for a package on the BitaKit marketplace (its MCP server or
  `/v1` API) before building a feature, and how to follow an item's install steps.

## 0.3.9

### Patch Changes

- 4937e8e: A settings section can be hidden from people who should not see it: `defineSettings(…, { visible })` takes `false` or a function of `{ services }` (type `SettingsSectionContext`) that re-runs when a service store it reads changes, and additional pages in `ui/settings/page.tsx` follow their plugin's rule unless they set their own. App Preferences gives the rule to the section's navigation Action, so the navigation and Quick Search hide it, and the new `useSettingsSections()` reads that Action, so the settings search, the base path and the page at the section's URL (which then reads as unavailable) agree. A rule that throws, or a rule without its Action, hides the section. Like an Action's `visible`, it shapes the UI only; the settings storage and the server still decide who may read or change the values. Until App Preferences has started (the server render, the first frames, a restart), a section whose rule has no answer yet renders nothing at its URL and at the base path instead of reading as unavailable. The settings catalog (`SettingsCatalogSection.visible`) carries the declared rule, and the app skill's settings reference describes `visible`.
- Updated dependencies [4937e8e]
  - @bitakit/core@0.3.9

## 0.3.8

### Patch Changes

- d447fc4: `bitakit publish` knows an item's page: for a version that is published already it hands in only the
  changed page of the `marketplace/` folder (or nothing, with exit code 0), and a page that was edited on the
  marketplace's website is never overwritten silently. When both changed, the command asks in a terminal and
  stops elsewhere; `--page folder` or `--page site` decides. The JSON result gains `change` (`version`, `page`
  or `none`).

  New command `bitakit marketplace pull`: writes the item's page as the marketplace shows it into
  `marketplace/` (text, icon, cover, screenshots in page order, videos, and `title`, `summary`, `docs` in
  `listing.json`), with `--dry-run`, `--yes` and `--json`.

  A marketplace without item pages is used as before.

- f6d9400: `bitakit publish` hands an app in to the marketplace as a **Starter**, a complete app people create with
  `npm create @bitakit/app@latest <folder> -- --starter <id>`. In an app's folder, `--starter` (or a yes in a
  terminal) packs the files Git tracks into one archive and hands it in with the `marketplace/` folder as its
  page; `marketplace/listing.json` then remembers the kind and the item id. The archive never holds
  environment files (only `.env.example`, whose comments are the questions a new app's creator is asked),
  `node_modules`, `.git`, build output, symbolic links or the `marketplace/` folder, and `--dry-run` lists
  every file and what was left out. The JSON result gains `type: "starter"` and `archive`.

  New command `bitakit marketplace open`: opens this folder's item on your desk on the marketplace's website
  (its page editor and versions), or the desk itself; `--no-browser` and `--json` only answer the address.

  The package now exports what reads a starter (`readStarter`, `unpackStarter`, `starterText`,
  `createCatalogReader`) for `@bitakit/create-app`, and depends on `tar`.

- 92bbac4: New command `bitakit publish`: inside a plugin package it hands one version in to a BitaKit marketplace as
  a draft and prints its preview link (`--submit` also hands it in for review). It writes the listing itself
  from `package.json` (name, version, description, `bitakit.title`, `memberOf`, `dependencies`), npm's
  integrity of the version and the package's `marketplace/` folder (`icon.*`, `cover.*`, `screenshots/`,
  `videos/`, an optional `README.md` and a `listing.json` with only the fields set by hand). `--dry-run`
  prints the listing and the files and sends nothing; `--json` is for scripts and agents. A folder that
  already holds one complete version is handed in as it is (`bitakit publish <folder>`).

  New commands `bitakit login`, `logout`, `whoami` and `marketplace status`. `login` shows a code, the
  person confirms it on the marketplace, and the computer receives a publisher key of its own for one
  publisher (not the person's sign-in; 90 days; revocable on the marketplace), stored in the user's config
  folder and readable only by them. `publish` uses that key, or `BITAKIT_MARKETPLACE_TOKEN` when it is set
  (CI jobs and servers). `marketplace status` lists what was handed in with the reviewer's notes.

- a841089: `bitakit build` registers a package's layout files (`ui/layouts/<family>.tsx`,
  `ui/layouts/<family>/<variant>.tsx`) as candidates for `layout.<family>`, as it does for a plugin inside an
  app; until now they were compiled and then left out. `dist/plugin.slots.json` gains `contributions`: the
  components a package puts into slots (`slot`, the variant as `key`, `file`).

  `bitakit shell`, `bitakit slots` and `bitakit doctor` list the candidates of installed packages from that
  record. `bitakit shell use` also takes an installed package's name (`npx bitakit shell use @acme/rail`); a
  plugin's or a package's name alone means its `default` variant and the command names the others. New option
  `--all` chooses every part a package brings (a frame, a sign-in frame, screens). A package built with an
  older CLI records no candidates: rebuild it with this one.

  The app skill's layout reference describes Shell's frame options, the parts a frame composes and how to
  offer a frame as a package.

- Updated dependencies [a841089]
- Updated dependencies [6b6e77b]
  - @bitakit/discovery@0.3.6
  - @bitakit/core@0.3.8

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

- d2e7b20: `bitakit build` ships a plugin's `permissions.ts` in both entries, as an app's own plugin does,
  with `PermissionMap` types; built packages dropped it before. It also writes
  `dist/plugin.permissions.json`: what the plugin declares, each server operation's literal
  `access`, and the source files whose values are not literals, so tools such as the marketplace
  read permissions instead of asking publishers to list them. A `permissions.ts` without a default
  export now fails the build, naming the file. Discovery's `describeModule` reports `permissions`,
  server operations carry their literal `access`, and `describePermissions(file)` reads a
  `permissions.ts` without running it.
- Updated dependencies [8187dde]
- Updated dependencies [6064a92]
- Updated dependencies [d2e7b20]
  - @bitakit/core@0.3.7
  - @bitakit/discovery@0.3.5

## 0.3.6

### Patch Changes

- 6cf4d4a: Services and server operations know which app they serve: `application` (`{ bundle, version }`)
  in the service context and in `execute`. Discovery writes the app's bundle and package metadata
  into the generated server file as well as the client file.
- Updated dependencies [6cf4d4a]
- Updated dependencies [3eb4976]
  - @bitakit/core@0.3.6
  - @bitakit/discovery@0.3.4

## 0.3.5

### Patch Changes

- cf8c8a4: `@bitakit/orpc` and `@bitakit/mcp` build `dist` before packing; their 0.3.1 tarballs shipped without it and could not be imported. `bitakit doctor` reports the installed version of packages that do not export `./package.json`, such as `@bitakit/core` and `@bitakit/next`, instead of "missing". New Next.js apps start from create-next-app 16.4.6 (Next.js 16.4.6), which fixes the moderate advisories in Next.js 16.0.0–16.4.4.

## 0.3.4

### Patch Changes

- 4de4207: Add the BitaKit package preview card to each package README.
- Updated dependencies [4de4207]
  - @bitakit/core@0.3.5
  - @bitakit/discovery@0.3.3

## 0.3.3

### Patch Changes

- 636efcb: Packages ship server halves: `bitakit build` writes `dist/server.js`, `dist/server.d.ts` and `dist/server.json` for a package's `server/` folder (and the browser entry now carries its `installers/`); a package declares it with `bitakit.server`, and an app's generated server file loads it. The app decides which package operations go over HTTP with `server.publish` in `bitakit.config.ts` (`ServerOptions.publish`); installing a package never adds endpoints by itself. The CSS audit skips the server entry.
- d113780: A discovered plugin can install a contribution kind from a file: `installers/<kind>.ts` (browser) or `server/installers/<kind>.ts` (server), default-exporting `defineInstaller<'<kind>'>(…)`. Discovery turns them into the plugin's `installs`; `bitakit add installer <plugin>/<kind> [--server]` writes one.
- 2fd4654: The scheduler runs on the server: tasks and schedules are a server-only contribution kind (`server/contributions/tasks|schedules/`) and the package ships a server half, so the generated server file installs the scheduler with them. For one minor version the old place `contributions/tasks|schedules/` keeps running where it ran before (the browser composition), with a warning per file (a kind's new `movedFrom: 'client'` option). `bitakit migrate` moves those files under `server/`: whole kind folders with their data files, dotted and record files, and old root files with a default export; relative imports are adjusted, and other importers and `entries` overrides are reported. Generation refuses one task ID in both the old place and `server/` (it would run twice), and `bitakit doctor` counts an installed package's server half as server content. `@bitakit/scheduler` declares the discovery it needs (optional peer `^0.3.2`).
- ab106bc: The generated server takes its rate limits from `bitakit.config.ts` (`server.rateLimit: { limit?, windowMs? } | false`, checked at generation). Who the client is and a shared store are code: a server service that provides the new `rateLimit` contract (`@bitakit/core/server`) supplies `key` and `store`; options passed to `createServer` win over it. A server now drains a public call that is still waiting in an async rate-limit store before it stops. The app skill and the server docs now describe the built-in rate limit, CORS for trusted origins and the transport packages.
- Updated dependencies [e4e9440]
- Updated dependencies [a8f1ce8]
- Updated dependencies [636efcb]
- Updated dependencies [d113780]
- Updated dependencies [2fd4654]
- Updated dependencies [ab106bc]
- Updated dependencies [faa7969]
- Updated dependencies [70d0d5c]
- Updated dependencies [74a2b30]
  - @bitakit/core@0.3.3
  - @bitakit/discovery@0.3.2

## 0.3.2

### Patch Changes

- 40e8687: `bitakit add action|service|interceptor <plugin>/<name> --server` writes into the plugin's `server/` folder; for an Action it also writes a `mountServer` test (a member, a member of another organization, a signed-out caller), the button that calls the operation through `remote` and, when no route serves it yet, the RPC route. `bitakit doctor` checks the server boundary (browser code that reaches a `server/` folder, `@bitakit/core/server` or the generated server file; server code that imports React or its `ui/`) and warns about a missing RPC route, a missing `requestContext` provider or a discovery without server support. `info` lists server Actions, services and interceptors as `server:<id>`, `generate` names the server file, and the agent rules gain a server row. The app-development skill has a new `references/server.md` recipe, and its data recipe keeps the data in the plugin's server half instead of an API route.
- Updated dependencies [40e8687]
- Updated dependencies [40e8687]
  - @bitakit/core@0.3.2
  - @bitakit/discovery@0.3.1

## 0.3.1

### Patch Changes

- 926d99a: `bitakit shell` shows the app's frame (the replaceable part `layout.app`): what renders, the candidates and the choice. `bitakit shell use <name>` writes the choice into `bitakit.config.ts` and generates the wiring again; `bitakit shell reset` removes it. `--part <id>` does the same for another replaceable part such as `layout.auth`. The app-development skill explains how a plugin offers a frame as a shell.

## 0.3.0

### Minor Changes

- df00bdd: Start the 0.3 release line: roles and permissions as configuration.

  Plugins declare the resources and operations they own in `permissions.ts` (`definePermissions`); the app declares its base roles once in `src/roles.ts` (`defineRoles`, with `standard`, `label`, `description`, `grants` and the `customRoles` option). Discovery collects both, types role grants against the discovered catalog (`PermissionMap`, `RoleMap`) and, like the runtime start, rejects a resource declared twice, grants of unknown resources or operations, a standard role extended twice and roles outside the app. Core only owns this vocabulary; the authorization provider translates it and decides every check. `@bitakit/organizations` gets the provider-independent role contract: backends report the organization's roles (base and custom, with permissions for presentation) and the viewer's permissions; invitations and role changes take role IDs; custom roles and the invitation domain policy are optional backend capabilities, and `normalizeInvitationDomain` is the one domain check that settings screens and providers share. The service offers assignable roles for choices only; the provider enforces every rule on the server.

### Patch Changes

- Updated dependencies [df00bdd]
  - @bitakit/core@0.3.0
  - @bitakit/discovery@0.3.0

## 0.2.11

### Patch Changes

- aa5e408: Report available BitaKit updates alongside Doctor health checks, with a focused read-only mode and explicitly authorized project upgrades and guarded agent-file refresh. Registry failures preserve local diagnostics.

## 0.2.10

### Patch Changes

- c822eea: Require app agents to check existing solutions for each new capability and search official BitaKit packages on npm when local code or installed packages do not satisfy it, before implementing equivalent functionality.

## 0.2.9

### Patch Changes

- c84b956: Remove bundled package cover artwork and its package metadata and exports.
- Updated dependencies [3917b35]
- Updated dependencies [c84b956]
  - @bitakit/core@0.2.9
  - @bitakit/discovery@0.2.6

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
  - @bitakit/discovery@0.2.5

## 0.2.7

### Patch Changes

- 4ccdd11: Ship a `CLAUDE.md` beside the package's `AGENTS.md`. It only imports `AGENTS.md`, so Claude Code
  reads the same complete guide as other coding agents.
- 4ccdd11: Create plugin-local AGENTS.md and CLAUDE.md files with `bitakit add plugin` in default,
  example and minimal modes. The guide describes the plugin's actual starter files and contracts;
  the bundled app development skill explains how to keep each plugin's guidance with its code.

  Refine the skill's task scope, package-version guidance and verification workflow. Keep complete
  examples in references, add app/package bootstrap and plugin-guide examples, and reuse existing
  authorization and CLI tooling instead of prescribing redundant checks or confirmation steps.

- Updated dependencies [4ccdd11]
- Updated dependencies [8f99932]
  - @bitakit/core@0.2.6
  - @bitakit/discovery@0.2.4

## 0.2.6

### Patch Changes

- d5c8334: The app development skill gains best practices and verified samples: a "Choose the mechanism"
  table, a step-by-step Bookmarks feature (`references/worked-example.md`), loading and saving data
  through an API route with loading and error states and a headless test (`references/data-and-api.md`),
  and common mistakes with their fixes and naming conventions (`references/best-practices.md`). It
  also points agents to the Shell README's Theme files section for colors, fonts and themes.
- b3a686f: Every package ships an `AGENTS.md`: a guide for coding agents that use the package in an app,
  with what it provides, how to extend or replace it, its rules and a minimal example. The app
  development skill points agents to `node_modules/@bitakit/<name>/AGENTS.md`.
- 4e5ef15: `bitakit add layout <family>[/<variant>]` writes a candidate of `layout.<family>`, with
  `--plugin <id>` into an app plugin's `ui/layouts/`. `bitakit slots` shows which candidate renders
  each replaceable part (`--json`: `selection`), and doctor checks that replaceable parts are
  decided and that `choose` names single slots. The app skill gains the recipe
  `layouts-and-screens.md`, and agents are told to read each package's `AGENTS.md`.
- Updated dependencies [b3a686f]
- Updated dependencies [4e5ef15]
- Updated dependencies [4e5ef15]
  - @bitakit/core@0.2.5
  - @bitakit/discovery@0.2.3

## 0.2.5

### Patch Changes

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
