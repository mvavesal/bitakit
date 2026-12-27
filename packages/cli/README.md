# @bitakit/cli

![BitaKit CLI. Manage BitaKit from the terminal.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/cli.webp)

The `bitakit` command for BitaKit projects: wire an existing app, add plugins and their files
from templates, generate the wiring, migrate a 0.1 project, check a project for common problems,
build plugin packages and hand them in to the marketplace. New in 0.2.

Apps created with `@bitakit/create-app` 0.2 already include it as a dev dependency. Elsewhere:

```sh
npm install --save-dev @bitakit/cli
```

Run it with `npx bitakit <command>` when installed, or
`npx @bitakit/cli@latest <command>` to use the latest published CLI directly.

## Wire an existing app

```sh
npx @bitakit/cli@latest init
```

In an existing Next.js or TanStack Start app, `init` writes `bitakit.config.ts`, wraps
`next.config` with `withBitaKit` (or adds `bitakit()` to the Vite plugins), mounts
`<BitaKitProvider>` around `{children}` of the root layout, adds the catch-all route that renders
`<PluginPage />`, ignores `src/bitakit.gen.*`, appends the agent rules to `AGENTS.md` and makes `CLAUDE.md` import it (an existing `CLAUDE.md` only gains the `@AGENTS.md` line). It also delivers the
`bitakit-app-development` skill in the native project folders for Codex and Claude Code; existing
skills at either path are preserved (see [Keep agent files current](#keep-agent-files-current)). It prints what it wrote (`+` new file, `~` changed file) and what
it skipped. Files that already carry the wiring are never touched, so it
is safe to run again; a shape it cannot edit (for example a CommonJS `next.config.js`) is
skipped with the line to add by hand. Packages are not installed: `init` lists the missing ones
(`@bitakit/core`, `@bitakit/discovery`, `@bitakit/ui` and the framework adapter, plus `@bitakit/cli`
as a dev dependency for the `bitakit` command). Then run `generate` and `doctor`.
`create-bitakit-app` writes the same wiring for new apps from the same templates.

The skill (`SKILL.md` and its `references/` recipes) is copied to `.agents/skills/` for Codex and
most other agents and to `.claude/skills/` for Claude Code. `create-app` includes it
in new apps; `npx @bitakit/create-app .` creates the app in a folder that holds only `.git` and
agent files, so the skill lands where an open agent session works. See the [skill README](skills/bitakit-app-development/README.md) for how to use it
and requests to try.

## Set an installed package up

```sh
npm install @acme/orders
npx bitakit setup @acme/orders
```

`setup` writes what an installed plugin package needs from the app, for the named packages and the
plugin packages they bring:

- `bitakit.config.ts`: the operations they expose (`server.publish`), so the browser may call them;
- `src/roles.ts`: the permissions they declare. The role with `standard: 'owner'` gets all of them,
  the one with `standard: 'admin'` too, except that it only reads what has both `read` and `manage`
  (a paid plan). No other role gets any;
- the files of their [`template/` folder](#files-for-the-app-template): a route, a service, a link
  in the navigation, with the packages, environment names and ignored paths these files need.

It only adds. A file, a permission or a published operation the app has stays as it is, so running it
again writes nothing. It prints what it wrote, the install that is left when it added a package, and
the line to write by hand where it could not edit a file. Keys, plans and texts stay yours; the
package's guide names them.

## Update BitaKit

Keep every `@bitakit/*` package on one release line (now 0.3.x). Only packages whose
shipped content changed get a patch release, so patch versions may differ within a line; `doctor`
accepts that and reports packages on different lines as an error.

Within a line, `npm update` installs the newest patches the caret ranges allow. Name the
`@bitakit/*` packages your `package.json` lists (plain `npm update` updates every dependency):

```sh
npm update @bitakit/core @bitakit/ui @bitakit/next @bitakit/cli @bitakit/discovery
```

`package.json` keeps its ranges; `package-lock.json` records the new versions.

A new line is outside those ranges. Install all `@bitakit/*` packages at it in one command, here
0.3; each keeps its place in `dependencies` or `devDependencies`:

```sh
npm install @bitakit/core@0.3 @bitakit/ui@0.3 @bitakit/next@0.3 @bitakit/cli@0.3 @bitakit/discovery@0.3
```

Do not move one package alone (for example `npm install --save-dev @bitakit/cli@latest`): once a
new line is out, that splits the app across two lines. Follow the new line's upgrade guide when
it has one, then refresh the agent files and check the project:

```sh
npx bitakit init --update-agent-files
npx bitakit doctor
```

### Keep agent files current

The installed `SKILL.md` records the CLI version and a checksum of the files as shipped in its
frontmatter `metadata`. After updating the BitaKit packages, run:

```sh
npx bitakit init --update-agent-files
```

It installs a missing skill copy, replaces a copy nobody edited with this version's skill, and
replaces the BitaKit block of `AGENTS.md` (between its `bitakit-agent-rules` markers) with the
current rules; keep your own rules above or below that block. A skill copy you edited is
kept and reported; delete its folder and run the command again to take the new version. `doctor`
warns when a copy is missing or older than the installed CLI, when the two copies differ, or when
the `AGENTS.md` block differs from the current rules.

The command follows local provider components rendered by the root layout. A SaaS app can keep
its authentication plugins in `src/components/providers.tsx` without adding another runtime
when an agent refreshes the installed skills.

The same command copies the agent skills your plugins ship: every installed plugin package's
`dist/skills/<name>/` and every enabled app plugin's `skills/<name>/` go into
`.agents/skills/<name>/` and `.claude/skills/<name>/`, stamped with the package's version and
name. The same rules hold: a missing copy is written (plain `bitakit init` does that too), an
unedited one follows a newer package with `--update-agent-files`, and an edited copy or one
another package installed is kept. When two packages ship a skill of the same name, neither is
copied and the command names both. Installing a package never copies its skills by itself, and
neither does `dev` or a build: run the command after `npm install`.

## Add a feature

```sh
npx bitakit add plugin notes
```

This creates `src/plugins/notes/` with a page at `/notes` and, with Shell, its navigation
Action; discovery connects it, so there is nothing to register. `--example` writes a complete
feature (the service `notes.list`, events, Actions, page); `--minimal` only that service, its
events and one action.

All three modes also write the plugin's own `AGENTS.md` with its starter purpose, actual files,
public IDs and checks, plus a `CLAUDE.md` containing `@AGENTS.md`. Keep that local guide current
as the feature develops; it is not replaced by `init --update-agent-files`.

Add single files to an existing plugin (inside a plugin package, give only the name):

```sh
npx bitakit add action notes/archive        # actions/archive.ts        → notes.archive
npx bitakit add service notes/search        # services/search.ts       → services.notes.search
npx bitakit add page notes/archive          # ui/pages/archive.tsx      → /notes/archive
npx bitakit add interceptor notes/audit     # interceptors/audit.ts
npx bitakit add config notes/limits         # configs/limits.ts         → app.config.notes.limits
npx bitakit add events notes                # events.ts
npx bitakit add layout auth/split           # src/layouts/auth/split.tsx → a candidate for layout.auth
npx bitakit add layout auth --plugin brand  # src/plugins/brand/ui/layouts/auth.tsx
npx bitakit add theme ocean                 # src/themes/ocean.json      → app:ocean under Settings → Themes
npx bitakit add theme ocean --plugin brand  # src/plugins/brand/themes/ocean.json → plugin:brand:ocean
npx bitakit add skill brand-voice --plugin brand # src/plugins/brand/skills/brand-voice/SKILL.md
```

A theme file holds `$schema`, the id, a name and paired light and dark colors; tokens it leaves
out inherit the central theme (`@bitakit/shell`'s README, "Theme files"). Inside a plugin package
`add theme ocean` writes `src/themes/ocean.json`; `bitakit build` ships it in `dist/themes/`, and
apps with Shell that install the package offer it under Settings → Themes. Nothing selects it.

`add skill <name>` writes an agent skill for coding agents in the open Agent Skills format:
`SKILL.md` with the frontmatter `name` (lowercase words joined by `-`, the folder's name) and
`description` (what it helps with and when to use it), and a short outline to replace. Inside a
plugin package it goes into `src/skills/<name>/`, which `bitakit build` ships in `dist/skills/`;
in an app it belongs to a plugin (`--plugin <id>`). Put longer material into
`references/<topic>.md` beside it. Leave `metadata` out of the frontmatter: the copy into an app
writes its install stamp there. `bitakit init --update-agent-files` copies the skill into an
app's agent folders.

The file path decides the ID; nested names such as `notes/team/invite` create
`actions/team/invite.ts` with the ID `notes.team.invite`. Existing files are never overwritten.

In an app, add a headless test for an existing plugin:

```sh
npx bitakit add test notes                  # tests/notes.test.ts at the app root
```

The test mounts `src/plugins/notes` with `mountPlugin` from `@bitakit/core/testing`, checks that
the plugin starts, then stops it; a stand-in for Shell is included when the plugin places Actions
in `shell.*` slots. The command prints the setup the app still lacks as commands (missing dev
dependencies, `"type": "module"`, a `test` script) and never edits `package.json`.

### Server operations

`--server` writes into a plugin's server half (`server/`, never bundled for the browser):

```sh
npx bitakit add action notes/archive --server      # server/actions/archive.ts → server:notes.archive
npx bitakit add service notes/store --server       # server/services/store.ts
npx bitakit add interceptor notes/audit --server   # server/interceptors/audit.ts
```

`add action … --server` also writes `tests/notes.archive.server.test.ts` (a member, a member of
another organization and a signed-out caller, through `mountServer`), the button
`actions/archive.ts` that calls `remote.notes.archive(input)` when the plugin has no button with
that ID, and the RPC route when no route calls `fetchHandler`: `src/app/api/rpc/[...path]/route.ts`
in Next.js (`app/` without `src/app`), `src/routes/api/rpc.$.ts` with TanStack Start, none in an
app without a server host. The endpoint follows `server.endpoint` of `bitakit.config.ts`. The
command prints the missing setup: `npm install zod`, the test setup, the `requestContext` provider
when no server service provides it, and newer `@bitakit/core`/`@bitakit/discovery` when the
installed ones lack the server half. It refuses inside a plugin package and for reserved names
(`then`, `catch`, `finally`, `subscribe`, `constructor`, `prototype`).

## Generate and migrate

```sh
npx bitakit generate            # write src/bitakit.gen.* (and bitakit.gen.server.ts for server halves)
npx bitakit generate --watch    # keep regenerating while files change
npx bitakit migrate --dry-run   # list the changes from a 0.1 layout
npx bitakit migrate             # apply them: bitakit.config.ts, folder-only files, ui/, generated imports,
                                # setup({ scope }), placement slot, slots.attach({ slot }), Foundation* →
                                # BitaKit* names and Core names moved from @bitakit/ui to @bitakit/core
```

The framework adapters run the generator themselves during `dev` and `build`; `generate` is for
scripts and type checks. After a migration, review the diff, then run `generate` and `doctor`.
The migrated `bitakit.config.ts` imports `defineBitaKit` from `@bitakit/discovery`; install it as a
dev dependency if the project does not list it yet.

## Check a project

```sh
npx bitakit doctor          # human-readable report, exit code 1 on problems
npx bitakit doctor --json   # for CI
npx bitakit info [--json]   # the plugins, services, actions, events and pages; server ones as server:<id>
npx bitakit slots [--json]  # every slot you can fill: owner, accepts and this app's contributions
npx bitakit shell           # the app's frame: what renders, the candidates, the choice
npx bitakit shell use <name>  # pick a frame: writes choose in bitakit.config.ts (reset removes it)
```

When a plugin is switched off, Doctor identifies its component slots from their static
declarations. Contributions to those slots stay inactive. A typo or an incompatible
slot still needs review. No disabled plugin code runs during this check.

Doctor checks links against local pages and the paths in each active package's
`dist/plugin.provides.json`, including parameterized paths such as `/email-designer/[id]`.
Catalog-only plugins and plugins with `pages: false` contribute no active routes. For an older package without a build record,
verify the page in the running app.

### Pick a frame

`bitakit shell` shows what renders a replaceable part of the app and its candidates: the frame
of normal pages (`layout.app`) by default, another part with `--part <id>` (`layout.auth`,
`screen.not-found`, ...). `--json` prints the part's state: `part`, `exists`, `owner`,
`candidates`, `renders` (`null` while the owner's default renders), `reason` and `choice`.

```sh
npx bitakit shell use rail:compact            # a candidate: "plugin:variant", a plugin or a variant
npx bitakit shell use @acme/rail              # an installed package's name: its plugin, its default variant
npx bitakit shell use @acme/studio --all      # every part the package fills: frame, sign-in frame, screens
npx bitakit shell use cover --part layout.auth
npx bitakit shell reset                       # back to the only candidate or the owner's default
```

`use` writes `choose: { '<part>': '<candidate>' }` into `bitakit.config.ts` (creating the file
when missing) and generates the wiring again. A plugin's name alone means its variant `default`
when it offers several, and the command lists the others; `--all` prints one line per part and
lists a part as still to choose where the package offers several candidates and none is
`default`. `--all` and `--part` exclude each other.

The candidates are the app's own layout and `ui/slots` files and what installed packages record
in their build (`dist/plugin.slots.json`), so a package's frame is listed without running the
package. The only candidate of a part renders without a choice; with several, the owner's
default stays until one is chosen, and Doctor reports the part under "Replaceable parts are
decided".

### Explicit update checks

Use `npx bitakit doctor --offline --json` for local checks without registry access. It returns `updateStatus: "skipped"` and cannot be combined with either update mode.

```sh
npx bitakit doctor --check-updates  # read-only registry lookup
npx bitakit doctor --update         # authorized BitaKit updates and agent-file refresh
```

Both accept `--json`; the two flags cannot be combined. Plain `doctor` reports local health
and available updates without installing anything. `--check-updates` focuses on updates only.
Registry failures leave local diagnostics and their exit status intact; JSON includes
`updateStatus: "unavailable"`. Each lookup has a bounded timeout and no retries.
The check reports the running CLI, project-declared
`@bitakit/*` packages, installed versions, registry `latest`, range/peer-filtered candidates,
and both skill copies. `latest` can belong to another release line. Candidates are advisory:
`npm-check-updates` filters declared ranges and peer constraints, while the package manager
and project tests validate the installed graph. Inaccessible results stay `unknown`, with a
nonzero exit status in `--check-updates`. Registry/auth settings remain with the detected npm, pnpm, Yarn or Bun
configuration; credentials are not printed. Peer inspection can also read other dependencies.

`--update` performs one fresh check, then uses the project's package manager to upgrade only
eligible declared BitaKit dependencies within their constraints. It refuses ranges allowing a
new release line and peer-filtered candidates a native range update cannot enforce. Native
resolution may update necessary transitive dependencies. It then runs the project-local CLI's
existing `init --update-agent-files`, preserving edited skills and user text outside managed
agent blocks. A failed install stops before that refresh; inspect the project diff before
retrying. The result includes `installedAfter` without another registry lookup. Run project
checks afterward. An external/global CLI is reported but never silently replaced; without a
project-local CLI, agent files are preserved and the report explains how to refresh them.
Workspace/catalog/file/URL dependency specifications are reported as unsupported rather than
rewritten. Unknown package managers or incomplete registry checks prevent mutation.

For a replaceable (`single`) slot, `slots` also prints which candidate renders, from the app's
files, the installed packages and `choose` in `bitakit.config.ts` (`renders app:split`, or
`renders the default: choose one of ...`); `--json` adds
`selection: { candidates, renders, reason, choice }`. Layout files count as candidates of
`layout.<family>`. A package's candidates come from the build record `bitakit build` writes
(`dist/plugin.slots.json`); a package built without it adds its candidates only at runtime.

Doctor checks package versions, duplicate copies of `@bitakit/core`, the config wrapper and
provider wiring, scripts that still force Webpack or `foundation-generate`, ignored generated
files, plugin pages and links no route reaches, colliding service names, `requires` entries that
name nothing, plugin dependency cycles, missing package styles, deprecated layouts, replaceable
parts without a decision (several candidates in the app's files or installed packages, or
`choose` entries for unknown or non-single slots) and agent files that are out of sync, and prints a fix for each problem.

For plugins' server halves, doctor walks the browser's import graph: from the generated client
files, the discovered client files and every `'use client'` file (in TanStack apps also the
route files, without the code Start strips) it follows value imports through tsconfig `paths`
and fails when one reaches a `server/` folder, `@bitakit/core/server` or `bitakit.gen.server`.
Type-only imports and `'use server'` modules are not followed. It also fails when server code
imports React, `@bitakit/ui` or its own module's `ui/`, and when code imports the generated server
file while no module has a server half. It warns when exposed operations have no route that calls
`fetchHandler`, when non-public operations have no `requestContext` provider (skipped when a
`provides` cannot be read statically), and when the installed `@bitakit/discovery` does not read
`server/` folders. `info` reports server Actions, services and interceptors with the kinds
`server-action`, `server-service` and `server-interceptor` and prints them as `server:<id>`.

The `requires` check reads the string literals of `requires` in services, actions, interceptors
and in `export const requires` of provider files. A name must be a service ID, an `exposeAs`
alias or the contract of a `provides` key of the app or a local plugin. Dotted names inside a
local plugin's namespace (`notes.list`) are checked exactly, including against plugins turned
off in `plugins.overrides`. Other names, such as the contract `auth`, can come from installed
plugin packages, from host `services` or from keys declared in other files, which doctor cannot
list, so they are only checked when none of those exist. The graph check reports a cycle in the `dependencies` of
`plugin.config.ts` as an error and enabled plugins that depend on disabled ones as a warning.

## Check a page in a headless browser

Plugin pages and slots render only in the browser, so an HTTP 200 proves nothing. With the dev
server running, `check-page` opens a page in headless Chromium and reports what rendered:

```sh
npx bitakit check-page /todos         # against --base-url, default http://localhost:3000
npx bitakit check-page /todos --json  # { "version": 1, ... } for agents and CI
npx bitakit check-page http://localhost:3230/todos --screenshot todos.png --timeout 60000
```

It waits for the network to go idle and for the BitaKit runtime to finish starting
(`<html data-bitakit-runtime>`, set by `@bitakit/ui`), then reports the final URL, HTTP status,
title, h1–h3 headings, a short excerpt of `<main>`, the runtime state, BitaKit errors (the
`[bitakit]` console errors: startup failures, such as a plugin turned off in development, and
other runtime errors), console
errors and warnings, page errors and failed same-origin requests. It exits with 1 when it saw
any error (warnings do not count) and 0 otherwise. `--timeout` (default 30000 ms) covers loading
and startup. The JSON report has `url`, `finalUrl`, `status`, `title`, `headings`, `text`,
`textSource`, `runtime` (`ready`, `starting`, `failed`, or `null` without a BitaKit provider),
`networkIdle`, `loadError`, `bitakitErrors`, `consoleErrors`, `consoleWarnings`, `pageErrors`,
`failedRequests`, `screenshot`, `errors` and `ok`.

The catch-all route answers unknown paths with status 200 and a "Page not found" state, so
read the headings as well as the exit code.

`check-page` uses the project's own Playwright (`playwright` or `@playwright/test`) and never
installs anything. Without it, it exits with 2 and prints the commands to run:

```sh
npm install --save-dev playwright
npx playwright install chromium
```

On Linux (containers, CI) install Chromium with its system libraries:
`npx playwright install --with-deps chromium`. A browser that cannot start also exits with 2.

## Build a plugin package

Inside a package created with `npx @bitakit/create-app my-plugin --plugin`:

```sh
npx bitakit build          # types, compiled sources and dist/plugin.js
npx bitakit build --check  # type-check only
```

The package's `package.json` declares `bitakit: { plugin: './plugin' }`; apps that install the
built package discover the plugin automatically.

### Slot declaration or UI contribution

```sh
bitakit add slot-definition notes/header/tools  # slots/header/tools.ts, owned by notes
bitakit add slot notes/app-bar/end              # ui/slots/app-bar/end.tsx, contributes UI
```

In a plugin package, omit the plugin prefix. `bitakit build` compiles definitions and augments
`SlotMap`; the generated `dist/plugin.slots.json` is a derived static inventory for Doctor.
Keep it with the published entry. Doctor reports duplicate contracts, component/contract
mismatches and unresolved computed records without executing plugin source. It does not prove
that a UI outlet is mounted or that a plugin is ready.

A package's layout files are candidates for the replaceable parts `layout.<family>`, as in an
app's own plugin: `ui/layouts/app.tsx` is `<plugin>:default` for `layout.app`,
`ui/layouts/app/<variant>.tsx` is `<plugin>:<variant>`, `ui/layouts/auth.tsx` frames the sign-in
pages. The inventory lists them and the package's `ui/slots` files as `contributions` (`slot`,
the variant as `key`, the source `file`), so `bitakit slots`, `bitakit shell` and Doctor name an
installed package's candidates, and a marketplace counts the parts a package fills.

`bitakit build` preserves `settings.ts` and `ui/settings/page.tsx` in the package factory and
emits SettingsMap augmentations. Custom/extra page descriptors, named page boundaries and
slot `when` exports pass through the same normalizers used for local app discovery.

`permissions.ts` ships in both entries, as in an app's own plugin, with `PermissionMap`
augmentations. The build also writes `dist/plugin.permissions.json` (version 1): `declares`
(what `permissions.ts` declares), each server operation's `access`, and `unresolved`, the source
files whose permissions or `access` are not literals. Tools such as the marketplace read it
instead of the publisher writing permissions by hand. A `permissions.ts` without a default
export fails the build: the name is reserved for `definePermissions`.

The third record is `dist/plugin.provides.json` (version 1): what the package offers, read from
its files: pages and the settings page, Actions with their titles, services, settings with
their defaults, configs, the slots it defines and fills, events, server operations with their
`access`, the themes of `src/themes/*.json` (id and name; the build copies the files to
`dist/themes/`) and the agent skills of `src/skills/<name>/SKILL.md` (name and description; the
build copies each folder to `dist/skills/`). A package with skills and nothing else is a `skill`
on the marketplace: its page needs no pictures. `unresolved` names the files whose values are not literals. The page commands
below make the "What you get" and "Configuration" tables of a marketplace page from the same
facts.

### Files for the app (`template/`)

An app writes no file for a package's operations and permissions: the build records them, and
`npx bitakit setup` reads the records. A package that also needs a file in the app (a route, a
service, a link in the navigation) ships it in `template/`: a `bitakit.template.json`, and beside it
the files at the paths they get in the app, all under `src/`.

```json
{
  "name": "Orders",
  "frameworks": ["next"],
  "dependencies": { "@acme/orders-client": "^1.2.0" },
  "env": { "ORDERS_KEY": "" },
  "ignore": [".data/"]
}
```

- `frameworks` (`["next"]` for a route) and `features` (plugin IDs such as `shell`) say which apps
  the files fit. In any other app `setup` names the files and leaves them to the person.
- `dependencies` and `devDependencies` are the packages the files import, `ignore` the paths they
  write at runtime.
- `env` names what a live server needs. A value development needs too is a step for a person: put it
  into the listing's `needs.setup`.
- Add `"template"` to `files` in `package.json`. `bitakit build` checks the folder and warns while the
  package does not ship it.

## Make the marketplace page

A package's `marketplace/` folder is its page on a BitaKit marketplace. Three commands build it;
none sends anything or needs a key:

```sh
npx bitakit marketplace init    # the page skeleton, both agent skills, the MCP config
npx bitakit marketplace shots   # the pictures of marketplace/shots.json, standard sizes, light and dark
npx bitakit marketplace check   # what the page still lacks, each finding with its fix
```

- `init` writes `marketplace/listing.json` (`title`, `summary`), `marketplace/README.md` (the
  page's outline with generated tables between `bitakit-provides` and `bitakit-configuration`
  markers), `marketplace/shots.json` (the scene list), the skills `bitakit-app-development` and
  `bitakit-plugin-publishing` under `.agents/skills` and `.claude/skills`, `.mcp.json` with the
  marketplace's MCP server, and the scripts `shots` and `page:check`. It never overwrites a file;
  a second run refreshes the generated tables (not while a source file is not written as
  literals), `--update` also unedited skill copies. A folder that is neither a plugin package nor
  an app is refused.
- `shots` opens every scene (`name`, `path`, optional `steps` with `click`, `fill`, `press` and
  `waitFor`, optional `shots`) in the project's Playwright and writes
  `marketplace/screenshots/NN-<scene>-<size>[-dark].png`. Sizes: `phone` 390 × 844, `tablet`
  820 × 1180, `laptop` 1440 × 900 (files at scale 2) and `large` 1920 × 1080. Without `--url` it
  starts the playground (in an app, the app) and stops it again. `--scene`, `--only`, `--scale`,
  `--sheet` (one overview picture, `.bitakit/shots-sheet.png`), `--timeout`, `--json`. A picture
  with a problem is not written, and an earlier file of its name stays. A run without `--scene`
  and `--only` also removes the files it wrote earlier that no scene gives any more (names
  spelled exactly as above), and no other file. Exit code 1 for a picture with a problem, 2 when
  Playwright or its browser is missing.
- `check` reads the folder as `publish` does and answers findings by name on four levels:
  `error` (the marketplace would refuse the version), `standard` (the bar of a good page: icon,
  cover, pictures with a phone and a dark one, summary, the text's sections, each with text
  under its heading), `tip` and `note` (a fact to know, such as a version that is not on npm
  yet). Exit code 0 and `"ready": true` when no error and no standard finding is left.
  `--offline` skips npm; `--json` answers
  `{ ready, findings: [{ name, level, message, fix, files }], wrote }`. `publish --dry-run`
  carries the same list as `check` for the page as it is on disk.

The rules (sizes, limits, finding names, outlines) live in `@bitakit/marketplace-format`; the
[CLI reference](https://mvavesal.github.io/bitakit/docs/cli#make-the-marketplace-page) has the
tables.

## Publish to the marketplace

`bitakit publish` hands one version of a plugin package in to a BitaKit marketplace as a draft.
It writes the listing (`bitakit.listing@1`) itself, so nobody copies a version or a hash by hand:

```sh
npx bitakit login              # once per computer: confirm a code in the browser
npx bitakit publish --dry-run  # the listing and the files; sends nothing and needs no key
npx bitakit publish            # uploads a draft and prints its preview link
npx bitakit publish --submit   # also hands the draft in for review
```

| Listing field              | Read from                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `id`                       | `marketplace/listing.json`; the first publish proposes `<publisher>/<package name>` and writes it there |
| `version`, `artifact`      | `name` and `version` in `package.json`, and npm's integrity of that version                             |
| `title`, `summary`, `docs` | `bitakit.title` (else the plugin ID in words), `description`, an https `homepage`                       |
| `product`                  | The one entry of `bitakit.memberOf`; `*` (every BitaKit app) without it                                 |
| `needs.plugins`            | `bitakit.dependencies`                                                                                  |
| `kind`                     | Always `bitakit.plugin`                                                                                 |
| `permissions`              | Left out: the marketplace reads them from the published package                                         |

The package's `marketplace/` folder is its page. Nothing in it is required, and the command says
what a good page still lacks:

```text
marketplace/
├─ listing.json   only what you set yourself (title, summary, product, needs, docs ...)
├─ README.md      the page's text; the package's own README without it
├─ icon.svg       square; svg, png, webp or jpg
├─ cover.png      the picture on the item's card
├─ screenshots/   pictures, shown in file-name order: 01-list.png, 02-editor.png
└─ videos/        MP4 files; tour.png beside tour.mp4 is its poster
```

- A description typed in `listing.json` wins over the one read from the package. `format`,
  `version`, `kind` and `artifact` come from the package alone; a typed one that differs is
  reported, and nothing is sent.
- The marketplace checks the listing with the format's own schema before a file is sent and
  again when all have arrived. Its issues are printed with the file they concern; the exit code
  is then 1.
- The version must be on npm. In a terminal the command offers to run `npm publish` (or
  `pnpm publish`, `bun publish`) first; elsewhere it stops and says so.
- The command publishes with a publisher key: the one in `BITAKIT_MARKETPLACE_TOKEN` when that
  is set, else the one `bitakit login` stored on this computer (see below). The key goes only to
  the marketplace, in the `Authorization` header; the files go straight to the addresses the
  marketplace answers, without it.
- `--marketplace <url>` or `BITAKIT_MARKETPLACE_URL` names another marketplace (https, or http on
  this machine); the default is `https://marketplace.bitakit.app`.
- `--yes` asks nothing: the proposed item id is taken, and a draft is submitted only with
  `--submit`. `--json` prints one object (`version: 1`): `ok`, `item`, `itemVersion`, `listing`,
  `files`, `hints`, `issues`, `change` (`version`, `page` or `none`, see the item's page below),
  `draft: { id, preview }` and `status` (`draft`, `submitted` or `approved`); a setup problem is
  `{ ok: false, error: { message } }`.
- `npx bitakit publish <folder>` hands in a folder that already holds one complete version (a
  `listing.json` with its `artifact`, and the files it names) exactly as it is.

### Publish an app as a Starter

A Starter is a complete app people create with one command and continue in their own code. Your
working app is the starter; nothing is converted:

```sh
npx bitakit publish --starter --dry-run  # the listing and every file of the archive
npx bitakit publish --starter            # uploads a draft and prints its preview link
```

The first hand-in the marketplace takes writes `"kind": "bitakit.starter"` and the item id into
`marketplace/listing.json`; from then on plain `npx bitakit publish` is enough (in a terminal
the command also asks instead of needing `--starter`). The app does not have to be on npm.

| In the listing                      | Read from                                                                                 |
| ----------------------------------- | ----------------------------------------------------------------------------------------- |
| `id`                                | `marketplace/listing.json`; the first publish proposes `<publisher>/<package name>`       |
| `version`                           | `package.json` (required; each version of a starter is published under its own)           |
| `kind`, `artifact`                  | Always `bitakit.starter` and the archive this command packs, with its SHA-256             |
| `title`, `summary`, `docs`          | `bitakit.title` or the name, `description`, an https `homepage`; a typed field wins       |
| `product`                           | `listing.json` when the app connects to a product (`id`, `range`); else an app of its own |
| `needs.setup`                       | `listing.json`: in words, what must exist before the app works                            |
| icon, cover, pictures, videos, text | The `marketplace/` folder, as for a plugin package                                        |

- **What is packed.** The files Git tracks or would track (not ignored), so the folder must be
  in a Git repository; `git init` is enough. Never packed: environment files (`.env`,
  `.env.local`, ...), `node_modules`, `.git`, build output (`.next`, `.output`, `.vercel`,
  `.turbo`), symbolic links and the `marketplace/` folder, which is the item's page. `--dry-run`
  lists every file with its size, and what was left out with the reason. A starter holds at most
  20,000 files and 200 MB unpacked.
- **`.env.example` is the setup form.** It is always packed when the app has one, and the
  comment above a variable is the question a new app's creator is asked:

  ```dotenv
  # The address of your KnightCMS site
  KNIGHTCMS_URL=
  # A read key from KnightCMS › Settings › API keys
  KNIGHTCMS_API_KEY=
  ```

  The value is the example an Enter keeps. A name with `SECRET`, `TOKEN`, `PASSWORD`, `PRIVATE`
  or `KEY` (without a public prefix such as `NEXT_PUBLIC_`) is typed hidden. The answers are
  written to `.env.local` on the creator's computer and go nowhere else.

- **Getting it.** `npm create @bitakit/app@latest <folder> -- --starter <publisher>/<slug>`
  (see [`@bitakit/create-app`](https://www.npmjs.com/package/@bitakit/create-app)). The
  marketplace reads every archive again when it arrives and shows your reviewer its files.
- The item's page, `--submit`, `--json` and the publisher key work as for a plugin package. The
  JSON result has `type: "starter"` and `archive` (`path`, `size`, `sha256`, `files`,
  `leftOut`).

### The item's page

An item has one page that everyone sees (title, summary, text, pictures, videos, documentation
link) beside its versions, which never change. The `marketplace/` folder is that page:

- **Change the page without a new version.** Edit the folder and run `npx bitakit publish`
  again. A version that is published already is not handed in again: the command hands in only
  the page, as a draft with its own preview link (`--submit` hands it in for review; an official
  publisher's page is shown at once). The marketplace keeps one page draft per item; a new one
  replaces it. When the page is the folder's already, it says that nothing needs handing in and
  exits with 0.
- **The page can also be edited on the marketplace**, on the publisher's desk. The command
  never overwrites such an edit silently:

  | The folder's page | The website's page | `bitakit publish`                                        |
  | ----------------- | ------------------ | -------------------------------------------------------- |
  | Unchanged         | Unchanged          | Hands in the version; nothing else to do                 |
  | Changed           | Unchanged          | Hands in the folder's page                               |
  | Unchanged         | Edited             | Keeps the website's page and suggests `marketplace pull` |
  | Changed           | Edited             | Asks which one stays; outside a terminal it stops        |

  `--page folder` (the folder's page replaces the website's) or `--page site` (the website's
  page stays) answers the question in a script or CI job.

- **`npx bitakit marketplace pull`** writes the page as the marketplace shows it into
  `marketplace/`: the text to `README.md`, `icon.*`, `cover.*`, pictures to `screenshots/`
  (named so that file-name order is the page's order), videos and posters to `videos/`, and
  `title`, `summary` and `docs` to `listing.json` where they differ from what the package says.
  Files of those roles that are no longer on the page are removed, after a yes in a terminal or
  with `--yes`; without one nothing is written. `--dry-run` prints what would change. Commit
  the result: the next `bitakit publish` takes the folder as unchanged. A `listing.json` that
  sets `icon`, `cover`, `images`, `videos` or `readme` itself is not rewritten: remove those
  fields first.

### Sign in

```sh
npx bitakit login                # prints a code and opens the marketplace
npx bitakit whoami               # the publishers this computer publishes for
npx bitakit marketplace status   # what you handed in, and what the reviewer said
npx bitakit marketplace open     # this folder's item on your desk, in the browser
npx bitakit marketplace pull     # the page as the marketplace shows it, into marketplace/
npx bitakit logout               # deletes the key here and on the marketplace
```

`bitakit login` shows a code and opens the marketplace's page for it. You sign in there as
always, compare the code and confirm. The terminal then receives a **publisher key of its own**,
for the publisher that is active in the marketplace's organization menu. Choose it there before
you confirm; with none chosen the page says "No publisher selected":

- It is a key, not your sign-in. It can hand in, submit and withdraw versions, page changes
  and product profiles for that one publisher and read their status. It cannot change members or settings,
  review anything or act for another publisher.
- It lasts 90 days and is listed on the marketplace under Settings › Organization › API keys,
  named after you and the computer, where an owner or admin can revoke it. Only owners and admins
  can confirm a sign-in.
- It is stored in your user config folder (`bitakit/marketplace.json`), readable only by you, one
  key per marketplace and publisher. Signing in again with another active publisher adds that
  publisher; a command then uses the key whose publisher starts the item id (`acme/…`), else
  the publisher signed in last. `bitakit whoami` lists them with their end dates and never
  prints a key.
- `bitakit logout` revokes the keys on the marketplace and deletes them here
  (`--publisher <slug>` for one).
- `--no-browser` only prints the address, for a terminal on another machine.

`bitakit marketplace status` lists your publisher's versions handed in, newest first: draft,
submitted, approved or rejected with the reviewer's note, each with its address. `whoami`,
`logout`, `marketplace status` and `marketplace pull` take `--json`.

### In CI

A CI job or a server does not sign in. An owner or admin creates a key on the marketplace under
Settings › Organization › API keys and stores it as a secret; `BITAKIT_MARKETPLACE_TOKEN` always
wins over a key from `bitakit login`. Publish to npm first, then hand the version in:

```yaml
- run: npm ci && npm run build
- run: npm publish
- run: npx bitakit publish --submit --yes
  env:
    BITAKIT_MARKETPLACE_TOKEN: ${{ secrets.BITAKIT_MARKETPLACE_TOKEN }}
```

## Inspection and explicit placement migration

`bitakit info` and `bitakit info --json` use the shared inventory schema:

```json
{ "version": 1, "static": { "plugins": [] }, "live": null }
```

This replaces the old raw discovery JSON. Files remain `resolution: "file"` with an unavailable
ID until resolved; installed package entrypoints can have `pluginId`/`declarations: null`.
The CLI does not execute plugins to invent live readiness. Config and Settings values are omitted.

`bitakit slots` answers "where can I put this?". It lists the slot contracts of the app, its
enabled plugins and installed packages (from their `*.slots.json`), plus name hints from package
manifests and `bitakit.config.ts`: the same set doctor counts. The human output groups them by
owner, one line per slot with what it accepts and its contribution count. `--json` prints:

```json
{
  "version": 1,
  "slots": [
    {
      "id": "todos.footer",
      "owner": "todos",
      "plugin": "todos",
      "contract": true,
      "accepts": "component",
      "policy": "list",
      "payload": false,
      "payloadKeys": [],
      "source": "src/plugins/todos/slots/footer.ts",
      "contributions": [
        {
          "kind": "component",
          "id": null,
          "plugin": "activity",
          "source": "src/plugins/activity/ui/slots/todos.footer.tsx"
        }
      ]
    }
  ],
  "unresolved": [],
  "unknownTargets": []
}
```

`owner` is the plugin ID of a local slot or the package name of an installed one; name hints
have `contract: false`. `payloadKeys` are read from a literal `z.object({ ... })` (or another
`.object({ ... })` schema). Contributions come from the app's own files (`ui/slots` components,
layout files and Actions whose literal `slots` list names the slot) and from the components
installed packages list in their `*.slots.json`; a package's Actions and whatever `setup()`
attaches join at runtime.
Nothing is executed. A value the files do not state literally is `null` (package payloads, for
example), and files that could not be read are listed in `unresolved`. `unknownTargets` lists
contributions to a slot nobody declares (`{ slot, kind, id, plugin, source }`), such as a misspelled
name; they render nowhere. The human output lists both after the slots.

```sh
bitakit add slot-definition notes/toolbar
bitakit add settings-page notes
bitakit migrate --navigation-slot shell.navigation --dry-run
# Review the diff before running the same explicit migration without --dry-run.
bitakit doctor
```

Doctor warns about literal `groups: ['navigation']` Actions without explicit placement when
Shell is installed. The opt-in migration adds the chosen `slots` target and retains logical
groups. It skips spread-based ambiguous objects; imported/computed declarations require manual
review. No group name is automatically reinterpreted as a slot. Migration scans the app source
root; externally included plugin directories require their own review. For a legacy 0.1 layout,
finish/review the layout migration before previewing placement changes.

`settings-page` writes `ui/settings/page.tsx` and uses the existing `renderField` callback;
`@bitakit/app-preferences` must be installed. It creates neither a value store nor navigation
Actions. Templates never overwrite existing files.

## Discover extensions and check the package

In a trusted project, use `npx bitakit add --list --json` first. The list comes from the
installed packages and the project's discovery configuration. It includes the source of each
kind, its runtime, example command when available and local contribution files. Only enabled
local plugins contribute files. A separate list describes installed packages from their build
records. It describes build-time availability, never a user's permissions.

Use the example with `--dry-run` to preview a provider template. Use `<plugin>/<name>`
in an app or just `<name>` in a package. A generator may write companion files. In a package,
declare its provider in dependencies or peerDependencies first. The generator can add the
provider's plugin ID to `bitakit.dependencies` and expose the standard server entry. Review
those changes. When names conflict use `npx bitakit add extension <kind> <target>`.

Run `npx bitakit test --json` in trusted code. This runs project scripts. In an app it
runs the available typecheck, Doctor and tests. In a package it builds and exercises the
packed entry points in a temporary consumer with the project's installed peers. It checks
the declared extensions, theme files and skill copies for both agents. Check skips, and
test behavior in a real host too. Run `npx bitakit test --marketplace` to include offline
page checks and refresh generated tables. Add `--shots` to capture the configured scenes.
Use `npx bitakit publish --dry-run` to preview the hand-in. Release the package, upload
a draft and submit for review as separate, explicit steps.

For public discovery use `npx bitakit marketplace search <words> --json` and
`npx bitakit marketplace plan <publisher/slug> ... --json`. They read the catalog without
using publisher keys or executing any returned commands.
