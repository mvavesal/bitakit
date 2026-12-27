# @bitakit/create-app

## 0.3.11

### Patch Changes

- 768b5bf: `--with` sets the items up after the install, as `npx bitakit setup` does: their operations, the permissions of owner and admin, and the files they bring. The plan says before anything is created what this opens for each item and who may use it, the closing message what was written; "Before it works" lists only what a person has to do. A new app gets at least the CLI this generator was released with, so every command it names exists.
- 768b5bf: The next steps name the tables before the first start: an app that keeps its own data prints
  `npx bitakit-data migrate` between the install and `npm run dev`.
- Updated dependencies [768b5bf]
- Updated dependencies [768b5bf]
  - @bitakit/marketplace-format@0.3.5
  - @bitakit/cli@0.3.20

## 0.3.10

### Patch Changes

- c74d452: Compare two verified Marketplace starter releases with a local app using --compare-from. Show changed paths, local conflicts and new configuration names in text or JSON. Include the upgrade workflow in the app development skill. Doctor supports local checks with --offline and recognizes links under a scoped Next.js page catch-all.
- Updated dependencies [c74d452]
  - @bitakit/cli@0.3.19

## 0.3.9

### Patch Changes

- c4885b1: Preserve client, server and shared contributions in packed plugins. Discover provider-owned generators through bitakit add --list, check local packages with bitakit test, and search or plan from the CLI. Publish extension metadata for people and agents. Add Email Designer templates, shared blocks and brand styles and Workflows step and trigger examples. Offer a replaceable sign-in prompt on protected Marketplace routes after sign-out or session expiry. Give listing descriptions the full column and show an icon for every skill and extension.
- Updated dependencies [c4885b1]
  - @bitakit/discovery@0.3.12
  - @bitakit/cli@0.3.18
  - @bitakit/marketplace-format@0.3.4

## 0.3.8

### Patch Changes

- a309d0b: Show included packages, advertised agent skills and remaining setup and permission choices when previewing a SaaS app. Preserve an existing provider wrapper during agent skill refresh and check navigation against installed plugin pages. Keep native authentication navigation in the SaaS preset so successful sign-in and registration open a fresh session. Honor the generator's minimum CLI version and explain how to combine marketplace features with the SaaS preset.
- Updated dependencies [a309d0b]
  - @bitakit/cli@0.3.16

## 0.3.7

### Patch Changes

- 89c129a: `--preset saas` starts an app from the SaaS base: sign-in with Better Auth, organizations with
  roles, settings kept on the server for each person and organization, and jobs that survive a
  restart. A preset is a template that ships with the generator in `presets/<name>/` and follows the
  same manifest and rules as the other templates.
- Updated dependencies [16c6d22]
- Updated dependencies [16c6d22]
  - @bitakit/cli@0.3.13
  - @bitakit/discovery@0.3.8

## 0.3.6

### Patch Changes

- fd5ac7a: Generated apps and plugin packages depend on `@bitakit/discovery` and `@bitakit/shell` from 0.3.7, the releases that read the themes and agent skills plugin packages ship, so a resolver that skips fresh releases or an older lockfile cannot install versions without them.

## 0.3.5

### Patch Changes

- ed0f617: `--plugin` writes a package that is ready for its marketplace page: the page skeleton and scene list, sample data in the playground, the scripts `shots` and `page:check`, Playwright as a dev dependency, both agent skills and the marketplace's MCP config at the package root, and `README.md`, `AGENTS.md` and `CLAUDE.md` in `files`. New options for `--plugin`: `--name @scope/name`, `--summary`, `--repository` and `--homepage`. Plugin names that `bitakit add plugin` refuses are refused here too.
- 7610f8d: `create-app <directory> --plugin theme` and `--plugin skill` start a plugin package that ships only a theme (`src/themes/<id>.json`, with the playground that offers it under Settings → Themes) or only an agent skill (`src/skills/<id>/SKILL.md`, without a playground), named like the plugin ID and without the sample feature, so its marketplace page is a Theme's or a Skill's from the start. `--plugin` alone still starts a feature package, and the first question of an interactive run offers all three. `@bitakit/cli` exports `themeFile` and `skillFile`, the starter files of `bitakit add theme` and `bitakit add skill`; the publishing skill names the two starts.
- 8689eba: New option `--with <items>`: adds items of the BitaKit marketplace to the app being created, such as `--with bitakit/layout-01,bitakit/scheduler`. One option for every kind of item; the ids are comma-separated and the option may be repeated. The generator reads and checks every item before anything is written, adds each npm package at the version its listing names, adds the feature an item is or needs, chooses an item for the replaceable parts it fills in `bitakit.config.ts`, and copies the agent skills the installed packages ship into `.agents/skills/` and `.claude/skills/`. A community publisher's item needs a yes, or `--yes` outside a terminal. `--with` works with `--template` and cannot be combined with `--starter` or `--plugin`. `--starter` and `--with` now read an item the same way: `--starter` with an item that is a package says to use `--with`, and a mistyped id is called a marketplace item, not a starter.
- Updated dependencies [ed0f617]
- Updated dependencies [8689eba]
- Updated dependencies [7610f8d]
- Updated dependencies [ed0f617]
- Updated dependencies [c84d957]
- Updated dependencies [c84d957]
- Updated dependencies [c84d957]
- Updated dependencies [808a60e]
- Updated dependencies [808a60e]
- Updated dependencies [808a60e]
  - @bitakit/cli@0.3.12
  - @bitakit/marketplace-format@0.3.1
  - @bitakit/discovery@0.3.7

## 0.3.4

### Patch Changes

- f6d9400: New option `--starter <publisher>/<slug>` (or `...@<version>`): start from a complete app of the BitaKit
  marketplace. The generator shows what it is and who published it before anything is written, asks before
  it creates a community publisher's app (installing runs its code; `--yes` outside a terminal), downloads
  the archive, checks it against the listing's SHA-256 and against what a starter may hold, and only then
  unpacks it. It asks the questions of the app's `.env.example` and writes the answers to `.env.local` (a file
  only its owner can read), names the package after the folder, removes other package managers' lockfiles,
  installs, and prints the starter's setup steps. A starter that is a BitaKit app gets this release's agent
  rules and skill.
  `--marketplace <url>` names another marketplace.
- 92bbac4: A plugin package (`--plugin`) now starts with a `marketplace/` folder for its page on the BitaKit
  marketplace, and its README and agent rules explain the folder, `npx bitakit login` and
  `npx bitakit publish`. The package depends on the CLI release that has the commands.
- Updated dependencies [d447fc4]
- Updated dependencies [f6d9400]
- Updated dependencies [92bbac4]
- Updated dependencies [a841089]
- Updated dependencies [a841089]
  - @bitakit/cli@0.3.8
  - @bitakit/discovery@0.3.6

## 0.3.3

### Patch Changes

- cf8c8a4: `@bitakit/orpc` and `@bitakit/mcp` build `dist` before packing; their 0.3.1 tarballs shipped without it and could not be imported. `bitakit doctor` reports the installed version of packages that do not export `./package.json`, such as `@bitakit/core` and `@bitakit/next`, instead of "missing". New Next.js apps start from create-next-app 16.4.6 (Next.js 16.4.6), which fixes the moderate advisories in Next.js 16.0.0–16.4.4.
- Updated dependencies [cf8c8a4]
  - @bitakit/cli@0.3.5

## 0.3.2

### Patch Changes

- 4de4207: Add the BitaKit package preview card to each package README.
- Updated dependencies [4de4207]
  - @bitakit/cli@0.3.4
  - @bitakit/discovery@0.3.3

## 0.3.1

### Patch Changes

- 8ba91f5: Start an app from a template: `--template <directory>` copies a template folder's files into the new app, adds its packages to `package.json` and its environment names to `.env.example`. A template is described by `bitakit.template.json` (name, frameworks, features, dependencies, env, next) and is checked before anything is written.
- Updated dependencies [926d99a]
  - @bitakit/cli@0.3.1

## 0.3.0

### Minor Changes

- df00bdd: Start the 0.3 release line: roles and permissions as configuration.

  Plugins declare the resources and operations they own in `permissions.ts` (`definePermissions`); the app declares its base roles once in `src/roles.ts` (`defineRoles`, with `standard`, `label`, `description`, `grants` and the `customRoles` option). Discovery collects both, types role grants against the discovered catalog (`PermissionMap`, `RoleMap`) and, like the runtime start, rejects a resource declared twice, grants of unknown resources or operations, a standard role extended twice and roles outside the app. Core only owns this vocabulary; the authorization provider translates it and decides every check. `@bitakit/organizations` gets the provider-independent role contract: backends report the organization's roles (base and custom, with permissions for presentation) and the viewer's permissions; invitations and role changes take role IDs; custom roles and the invitation domain policy are optional backend capabilities, and `normalizeInvitationDomain` is the one domain check that settings screens and providers share. The service offers assignable roles for choices only; the provider enforces every rule on the server.

### Patch Changes

- Updated dependencies [df00bdd]
  - @bitakit/cli@0.3.0
  - @bitakit/discovery@0.3.0

## 0.2.7

### Patch Changes

- c84b956: Remove bundled package cover artwork and its package metadata and exports.
- Updated dependencies [3917b35]
- Updated dependencies [c84b956]
  - @bitakit/discovery@0.2.6
  - @bitakit/cli@0.2.9

## 0.2.6

### Patch Changes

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
  - @bitakit/discovery@0.2.5
  - @bitakit/cli@0.2.8

## 0.2.5

### Patch Changes

- 4ccdd11: Ship a `CLAUDE.md` beside the package's `AGENTS.md`. It only imports `AGENTS.md`, so Claude Code
  reads the same complete guide as other coding agents.
- 8f99932: Install the new app with the package manager that started the generator (`npm create`,
  `pnpm create`, `yarn create`, `bunx`), or the one named with `--package-manager`; the summary,
  next steps and the generated README use its commands. Plugin packages stay npm workspaces.
  `yarn create @bitakit/app` works with Yarn 1 through a `create-app` bin. Generated apps require
  `@bitakit/shell` 0.2.6 or newer: their error and not-found files need its 0.2.5 APIs and Yarn
  needs its declared peers, so a resolver that skips fresh releases cannot install an older Shell.
- Updated dependencies [4ccdd11]
- Updated dependencies [8f99932]
- Updated dependencies [4ccdd11]
  - @bitakit/cli@0.2.7
  - @bitakit/discovery@0.2.4

## 0.2.4

### Patch Changes

- b3a686f: Every package ships an `AGENTS.md`: a guide for coding agents that use the package in an app,
  with what it provides, how to extend or replace it, its rules and a minimal example. The app
  development skill points agents to `node_modules/@bitakit/<name>/AGENTS.md`.
- 4e5ef15: Next.js apps with Shell get `src/app/(app)/error.tsx` and `src/app/not-found.tsx`, which render
  Shell's replaceable `screen.error` and `screen.not-found`.
- Updated dependencies [d5c8334]
- Updated dependencies [b3a686f]
- Updated dependencies [4e5ef15]
- Updated dependencies [4e5ef15]
  - @bitakit/cli@0.2.6
  - @bitakit/discovery@0.2.3

## 0.2.3

### Patch Changes

- 7617e2d: New apps and plugin packages depend on the release line (`^0.2.0`) for every `@bitakit/*` package
  instead of the generator's own version, so the generator can be released without the other
  packages.
