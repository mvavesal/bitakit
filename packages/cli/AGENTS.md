# @bitakit/cli — guide for agents

> For agents building an app with this package (it ships in `node_modules/@bitakit/cli`). To
> change the package itself, follow the repository's own AGENTS.md instead.

The `bitakit` command. It scaffolds plugins and contributions, regenerates the wiring and
checks a project. It also ships the `bitakit-app-development` skill, which `create-app` and
`bitakit init` install into `.agents/skills/` and `.claude/skills/`: read that skill first.

For a new signed-in Next.js app, preview `--preset saas` with the selected `--with` items.
See the bundled skill's `references/create-app.md` for Email Studio, workflows, CRM and KnightCMS, including how to review plugin requirements, setup and role decisions.

Doctor reports views targeting a known, disabled component owner as inactive. Keep the
owner disabled if the feature is optional. Unknown slots and incompatible targets still warn.

Use `npx bitakit doctor --offline --json` when only local checks are needed. A skipped registry check makes no claim about available upgrades.

## Commands agents use

| Command                                                         | Does                                                                                                  |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `npx bitakit add plugin <name>`                                 | A plugin with a page and a navigation link (`--example`, `--minimal`)                                 |
| `npx bitakit add <kind> <plugin>/<name>`                        | `action`, `service`, `page`, `interceptor`, `config`, `slot`, `slot-definition`, `dialog`, `provider` |
| `npx bitakit add action <plugin>/<name> --server`               | The operation in `server/actions/`, its test, the button and the RPC route when missing               |
| `npx bitakit add service\|interceptor <plugin>/<name> --server` | A file in the plugin's `server/services/` or `server/interceptors/`                                   |
| `npx bitakit add events\|settings\|settings-page <plugin>`      | The plugin's single file of that kind                                                                 |
| `npx bitakit add layout <family>[/<variant>]`                   | A candidate for `layout.<family>` (`--plugin <id>` for a plugin)                                      |
| `npx bitakit add theme <id>`                                    | `themes/<id>.json` for Settings → Themes: app, plugin (`--plugin <id>`) or plugin package             |
| `npx bitakit add skill <name>`                                  | `skills/<name>/SKILL.md`, an agent skill: plugin package, or app plugin with `--plugin <id>`          |
| `npx bitakit add test <plugin>`                                 | A headless test, plus the setup commands it still needs                                               |
| `npx bitakit setup <package...>`                                | Writes what installed packages need from the app: published operations, permissions, their files      |
| `npx bitakit info --json`                                       | Plugins, services, Actions, events, settings, pages; server entries as `server:<id>`                  |
| `npx bitakit slots [--json]`                                    | Every slot, its owner, contributions and, for replaceable parts, what renders                         |
| `npx bitakit shell [use <name>\|reset] [--part <id>] [--all]`   | The app's frame (`layout.app`): candidates, what renders; `use` and `reset` write `choose`            |
| `npx bitakit doctor [--json]`                                   | Wiring, versions, routes, links, slots, replaceable parts, server boundary, agent files               |
| `npx bitakit check-page /<path> --json`                         | Opens the page headlessly and reports headings and errors (Playwright)                                |
| `npx bitakit publish --dry-run [--json]`                        | In a plugin package: the marketplace listing and files it would hand in; sends nothing                |
| `npx bitakit marketplace init [--json]`                         | Starts the package's marketplace page: listing, text outline, scene list, skills, MCP config          |
| `npx bitakit marketplace shots [--sheet] [--json]`              | The page's pictures at the standard sizes, light and dark, from `marketplace/shots.json`              |
| `npx bitakit marketplace check [--json]`                        | What the page still lacks, each finding with its fix; exit 0 when the page is ready                   |
| `npx bitakit publish --starter --dry-run [--json]`              | In an app: the listing and every file of the Starter archive it would hand in; sends nothing          |
| `npx bitakit whoami --json`, `marketplace status --json`        | Which publishers this computer publishes for; what was handed in and the reviewer's notes             |
| `npx bitakit marketplace pull --dry-run --json`                 | What pulling the item's page from the marketplace would write and remove in `marketplace/`            |
| `npx bitakit init --update-agent-files`                         | Refreshes AGENTS.md's BitaKit block and unedited skill copies; copies installed packages' skills      |

`add` never overwrites a file. Run `npm run typecheck` and `npx bitakit doctor` after changes;
doctor exits 1 on errors and names the fix.

## Set an installed package up

After `npm install <package>` run `npx bitakit setup <package>`. For the named packages and the
plugin packages they bring it publishes the operations they expose (`server.publish` in
`bitakit.config.ts`), grants the permissions they declare to the roles with `standard: 'owner'` and
`standard: 'admin'` (an admin only reads what has both `read` and `manage`) in `src/roles.ts`, and
adds the files of their `template/` folder. It only adds and is safe to run again; "Left to you"
lists what it could not write. Tell the user who may do what now, and which keys and choices the
package's guide leaves to them.

A package you write needs no list of these steps: `bitakit build` records its operations and
permissions. Ship a file the app must hold (a route, a service, a navigation link) in `template/`:
`bitakit.template.json` (`name`, `frameworks`, `features`, `dependencies`, `env`, `ignore`) with the
files under `src/`, and `"template"` in the `files` of `package.json`. `needs.setup` of its
marketplace page then holds only what a person has to do.

## Frames and other replaceable parts

`npx bitakit shell` is the short way to pick what renders a replaceable part (a single slot):
the app's frame by default, another part with `--part <id>` (`layout.auth`, `screen.not-found`,
...). `--json` prints the part's state (`part`, `exists`, `owner`, `candidates`, `renders`,
`reason`, `choice`): `renders` is `null` while the owner's default renders, and `reason` says
why no candidate does (`ambiguous`: several candidates and no choice).

- `shell use <name>` writes `choose: { '<part>': '<candidate>' }` into `bitakit.config.ts`
  (creating the file when missing) and generates the wiring again. `<name>` is a candidate
  (`plugin:variant`), a plugin, a variant only one plugin offers, or an installed package's name
  (`@acme/rail`, `@acme/rail:compact`): the command resolves it to the plugin's ID.
- A plugin's name alone means its variant `default` (the file `ui/layouts/<family>.tsx`) when it
  offers several; the command then lists the others. Without a `default` variant the name stays
  undecided and the command lists the candidates.
- `shell use <name> --all` chooses the plugin or package in every part it fills (a set: frame,
  sign-in frame, screens) and prints one line per part. Where it offers several candidates and
  none is `default`, that part is listed as still to choose. `--all` and `--part` exclude each
  other.
- `shell reset [--part <id>]` removes the choice: the only candidate or the owner's default
  renders again.
- The candidates come from the app's own files and from what installed packages record in their
  build (`dist/plugin.slots.json`), so a package's frame is listed without running it. A package
  built with an older CLI records none: rebuild it with the current one.

Installing a package that fills a part changes nothing by itself when the part has other
candidates. After `npm install`, run `npx bitakit shell` (or `npx bitakit slots`) and choose;
doctor's "Replaceable parts are decided" names every part that still needs a decision.

## Server operations

`add action <plugin>/<name> --server` writes `server/actions/<name>.ts`
(`access: 'organization'`, `expose: true`, zod `input`/`output`),
`tests/<plugin>.<name>.server.test.ts` (`mountServer`: a member, a member of another
organization, signed out), the button `actions/<name>.ts` calling `remote.<plugin>.<name>(input)`
when the plugin has none in any spelling, and the RPC route (`src/app/api/rpc/[...path]/route.ts`,
or `src/routes/api/rpc.$.ts` with TanStack Start) when no route calls `fetchHandler`. It prints
what is still missing (`npm install zod`, the test setup, a `requestContext` provider, newer
`@bitakit/core` or `@bitakit/discovery`) and never edits `package.json`. Replace the template bodies. The
`bitakit-app-development` skill's `references/server.md` has the rules.

Doctor fails when browser code (the generated client files, discovered client files, every
`'use client'` file and their value imports) reaches a `server/` folder, `@bitakit/core/server` or
`bitakit.gen.server`, when server code imports React, `@bitakit/ui` or its own `ui/`, and when code
imports the generated server file while no plugin has a server half. It warns when no route
serves exposed operations, when no service provides `requestContext`, and when the installed
discovery does not read `server/` folders.

`add plugin` (including `--example` and `--minimal`) writes an `AGENTS.md` inside that plugin
and a `CLAUDE.md` importing it. Read the local guide before editing the plugin. Keep its purpose,
contracts and checks there and update them with the code; shared rules stay in the app guide.

## Publishing a plugin package to the marketplace

`npx bitakit publish` hands one version of a plugin package in to a BitaKit marketplace as a
draft and prints its preview link; `--submit` also hands it in for review. It uploads with the
user's publisher key: `BITAKIT_MARKETPLACE_TOKEN` when set (CI jobs and servers), else the key
`npx bitakit login` stored on this computer. Run it without `--dry-run` only when the user asks,
and never write a key into a file, an argument or a log.

- `npx bitakit login` prints a code and opens the marketplace; the user confirms it in their
  browser and the computer receives a key for one publisher (90 days, revocable on the
  marketplace). Before they confirm, their browser must be signed in as an owner or admin of the
  publisher, with that publisher chosen in the organization menu; with none chosen the page says
  "No publisher selected". Run it only when the user asks to sign in or to publish, tell them the
  code, and wait: you cannot confirm it for them. Never open, print or copy the keys file
  (`bitakit/marketplace.json` in the user's config folder).
- "No publisher key" means the user has to run `npx bitakit login` (their own computer) or set
  `BITAKIT_MARKETPLACE_TOKEN` (CI). A refused stored key means signing in again.
- `npx bitakit whoami --json` and `npx bitakit marketplace status --json` are read-only:
  publishers, key end dates and states; versions handed in with `status`, the reviewer's `note`
  and an `address`. Use the note to fix a rejected version. `npx bitakit logout` only on request.
- `npx bitakit marketplace open --json` answers the address of the folder's item on the
  publisher's desk (its page editor and versions; the desk itself without an item id). It needs
  no key and opens nothing with `--json`: give the user the address, they are signed in there.

- The listing is written for you: `id` from `marketplace/listing.json`, `version` and the npm
  `artifact` from `package.json` and npm, `title` from `bitakit.title`, `summary` from
  `description`, `docs` from an https `homepage`, `product` from `bitakit.memberOf` (`*` without
  it), `needs.plugins` from `bitakit.dependencies`, `kind` always `bitakit.plugin`.
- The package's `marketplace/` folder is its page: `icon.*`, `cover.*`, `screenshots/` (pictures in
  file-name order), `videos/` (MP4; a picture with the same name is the poster), an optional
  `README.md` (else the package's own) and `listing.json` with only the fields set by hand.
- Build the page with the three page commands and the `bitakit-plugin-publishing` skill, which
  `marketplace init` installs beside the app skill (follow it; it holds the picture standard, the
  text outline and every finding's fix): `npx bitakit marketplace init` once,
  `npx bitakit marketplace shots --sheet` for the pictures (edit `marketplace/shots.json` and the
  playground's sample data, never write a screenshot script; look at `.bitakit/shots-sheet.png`),
  `npx bitakit marketplace check --json` until `ready` is true. They send nothing and need no key.
  The "What you get" and "Configuration" tables between the `bitakit-provides` and
  `bitakit-configuration` markers of `marketplace/README.md` are generated: never edit them.
- In `listing.json` a typed description wins; `format`, `version`, `kind` and `artifact` are
  never typed. Leave `permissions` out. Do not invent categories, a kind or a hash.
- `--dry-run --json` (`version: 1`) shows what would be handed in: `listing`, `files`, `hints`,
  `issues`, `ignored` and `check` (the page check's `ready` and `findings`). Fix every issue and
  every `error` and `standard` finding before the user publishes. Exit code 1 means issues; a
  setup problem prints `{ ok: false, error }`.
- The version must be on npm first; outside a terminal the command stops and says so. Do not run
  `npm publish` unless the user asked for it.
- `npx bitakit publish <folder>` hands in a folder that holds one complete version (a
  `listing.json` with its `artifact`) as it is.
- An item has one page beside its versions, and `marketplace/` is that page. For a version
  that is published already, `publish` hands in only the folder's changed page (`change: 'page'`
  in the JSON) or nothing (`change: 'none'`, exit 0). The page is a draft until `--submit`; the
  marketplace keeps one per item, and an official publisher's page is public at once. When the
  page was also edited on the marketplace's website and the folder's changed too, the command
  stops with an issue: the user decides between `--page folder` (the folder's page replaces the website's) and `--page site`
  (the website's stays). Never choose for them.
- `npx bitakit marketplace pull` writes the page as the marketplace shows it into
  `marketplace/` (text, pictures, videos; `title`, `summary`, `docs` in `listing.json`) and
  removes files that are no longer on the page. Show the user `--dry-run --json` (`write`,
  `remove`) first and run it with `--yes` only when they agree to the removals.

## Publishing an app as a Starter

A Starter is a complete app people create with
`npm create @bitakit/app@latest <folder> -- --starter <publisher>/<slug>` and continue in their
own code. `npx bitakit publish` in an app's folder hands it in: the app as it is, nothing is
converted. The rules above about keys, `--dry-run`, `--submit`, the item's page, `pull` and
asking the user first apply unchanged; the app does not have to be on npm.

- The command treats an app as a starter with `--starter`, or once `marketplace/listing.json`
  says `"kind": "bitakit.starter"` (the first hand-in the marketplace takes writes the kind and
  the item id there). Without either, outside a terminal, it stops and says so. Never add the
  kind to a plugin package or pass `--starter` there.
- The archive holds the files Git tracks or would track (not ignored); the folder must be in a
  Git repository (`git init` is enough, no commit needed). Never part of it: environment files
  (`.env`, `.env.local`, ...), `node_modules`, `.git`, build output (`.next`, `.output`,
  `.vercel`, `.turbo`), symbolic links and the `marketplace/` folder, which is the item's page.
  `--dry-run` lists every file with its size and what was left out and why: read that list with
  the user before a real hand-in, and remove anything private from Git first. At most 20,000
  files and 200 MB unpacked.
- `.env.example` is always packed when the app has one, and it is the setup form: the comment
  lines above a variable are the question a new app's creator is asked, the value its example.
  Write a comment for every variable and never put a real secret there. A variable whose name
  holds `SECRET`, `TOKEN`, `PASSWORD`, `PRIVATE` or `KEY` (and no public prefix) is typed hidden.
- `package.json` gives `version` (semver, required) and `description` (the summary, required
  unless `listing.json` sets `summary`); `title` is `bitakit.title` or the package name. Set
  `product` in `listing.json` only when the app connects to a product
  (`{ "id": "knightcms", "range": ">=0.3.0" }`); without it the starter is an app of its own.
  `needs.setup` lists in words what must exist before the app works. `kind` and `artifact` are
  never typed otherwise: the archive's name and hash are written for you.
- The JSON result has `type: "starter"` and `archive` (`path`, `size`, `sha256`, `files`,
  `leftOut`).

## Explicit updates

Plain `npx bitakit doctor` reports local health and available updates without installing.
Use `npx bitakit doctor --check-updates` for a focused update report; it is
read-only and supports `--json`. For an authorized BitaKit update, use `npx bitakit doctor
--update` (also `--json`), then run the project's checks. Registry failures do not suppress local health diagnostics; update status is unavailable.
The commands distinguish installed/running versions, latest and range/peer-filtered candidates;
unavailable results are unknown, not current. The native project package manager owns installation.
Updates preserve constraints, skip non-registry specifications and refuse ambiguous release-line
or peer selections. Existing `init --update-agent-files` refreshes through the project-local CLI,
preserving custom skills. External/global CLIs are never overwritten. Do not duplicate lookup
logic in a skill, schedule recurring checks, or ask again for authorization already given.

## Rules

- Replace template bodies and tutorial comments with the real implementation.
- `bitakit migrate` is the 0.1 upgrade; do not run it to tidy a current project.
- Install printed Playwright or test dependencies only within the user's authorized scope;
  obtain missing approval without requesting an authorization already given again.

## Passive package inspection

Info and Doctor read package metadata and static IDs without executing package entries or
discovery hooks. Info JSON adds provenance, package identity, parent, descriptive metadata and
membership to the version-1 inventory. Optional metadata problems warn; contradictory static
IDs in selected copies and conflicting startup IDs are errors. Physical copies remain visible;
unselected copies have `enabled: false` and Doctor reports their selection separately. `bitakit build` adds `pluginId` to its version-1
sidecar, accepts historical nonempty runtime IDs (including numeric-leading IDs), and retains
its npm-name fallback in `metadata.name`. New display titles use `bitakit.title`. Metadata
warnings identify their actual sources; ignored-file warnings stay in the contribution check.
Info text includes runtime plugin IDs and labels unselected physical copies separately from
disabled plugins. JSON includes `selected` and `diagnostics.identityConflicts`; Info and Doctor
use the same passive startup collision evidence. Unknown package versions are never printed
as JavaScript undefined. Inventory record keys can change when packages are hoisted differently.

`bitakit build` makes a package's layout files candidates, as in an app's own plugin:
`ui/layouts/<family>.tsx` is `<plugin>:default` for `layout.<family>`,
`ui/layouts/<family>/<variant>.tsx` is `<plugin>:<variant>`. It records them and the package's
`ui/slots` files as `contributions` in `dist/plugin.slots.json` (`slot`, the variant as `key`,
the source `file`). `slots`, `shell` and Doctor read that list, and a marketplace counts from
it which replaceable parts a package fills. Keep the file in the published `dist`.

`bitakit build` ships a plugin's `permissions.ts` in both entries and records
`dist/plugin.permissions.json`: what it declares, each server operation's literal `access` and
the `unresolved` files whose values are not literals. Keep it in the published `dist` and never
edit it; the marketplace reads it from the npm tarball. Write permissions and `access` as
literals (a local `const` is fine). Name other code anything but `permissions.ts`: a
`permissions.ts` without a default export fails the build.

`bitakit build` puts a package's files of server kinds into its server half
(`dist/server.js`, `contributions`): the kinds the package declares itself
(`bitakit.discovery`) and those of the packages it depends on. So a package brings a job
(`server/contributions/jobs/<name>.ts` with `@bitakit/jobs` as a dependency), a notification
topic or an audit event as a file, named `<plugin>.<file>` like an app plugin's. Kinds that run
in the browser are not part of it, and a typed name map (`JobMap`) does not list a package's
files yet.

`bitakit build` also records `dist/plugin.provides.json`: the package's pages, Actions,
services, settings with defaults, configs, slots defined and filled, events, server operations
and themes (id and name), read from its files. Keep it in the published `dist` and never edit it.
Doctor checks active packages' recorded pages against the app's routes and navigation links.
It skips catalog-only plugins and pages omitted by a `pages: false` override.
Keep the root provider in one place. Both `init` and Doctor follow local provider wrappers.
The build copies `src/themes/*.json` to `dist/themes/`, where apps find them; a theme file that is
no JSON object with an `id` and a `name` fails the build. A package with themes and no page is a
`theme` on the marketplace: `marketplace init` then writes one scene per theme that chooses it
under Settings → Themes.

Agent skills a plugin ships live in `skills/<name>/SKILL.md` (a package's `src/skills/`), in the
Agent Skills format: frontmatter `name` equal to the folder and a `description`, no `metadata`
(the install stamp goes there). The build checks them, copies each folder to `dist/skills/` and
lists them (name and description) in the provides record; a package with skills and nothing else
is a `skill` on the marketplace, with no pictures required. In an app,
`npx bitakit init --update-agent-files` copies the skills of installed packages and enabled app
plugins into `.agents/skills/<name>/` and `.claude/skills/<name>/`; an edited copy and a copy
from another source are kept, and two packages with the same skill name are reported, not
copied. Installing alone copies nothing. Tools call `writePackageSkills(root, { update })`.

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
