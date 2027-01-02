# @bitakit/marketplace — guide for agents

> For agents building an app with this package (it ships in `node_modules/@bitakit/marketplace`).
> To change the package itself, follow the repository's own AGENTS.md instead.

The BitaKit marketplace, one catalog for every BitaKit product: its format and catalog check, its
read-only `/v1` API with a client, the shared marketplace UI and the in-app plugin `marketplace`
that shows the catalog in an app and installs items through installers of other plugins.

The format itself (`listingSchema`, `pageSchema`, the kinds, install ways and install steps, the
starter rules) lives in `@bitakit/marketplace-format`, a package without React that also holds
the page standard and the page check. This package depends on it and re-exports every name it
exported before, so imports from `@bitakit/marketplace` keep working; code that needs only the
format, such as a server or a tool, can import the smaller package directly.

## Three layers

| Layer    | What it says                                   | Who sets it                                                                 |
| -------- | ---------------------------------------------- | --------------------------------------------------------------------------- |
| Facts    | Product and range, version, artifact, contents | Read from the item; written once per version                                |
| Kind     | What the item is (`knightcms.template`)        | Follows from the artifact; products declare kinds, the super admin approves |
| Category | The topic (`email`)                            | One list for all products, owned by the super admin                         |

## Records

- **Listing** (`bitakit.listing@1`, `listingSchema`): one item version. `id` is
  `<publisher>/<slug>`, `version` semver, `product.id` the product's `bitakit.bundle` or `*` for
  every BitaKit app, `product.range` a semver range. `artifact` is a file (`path`, `format`,
  `sha256`) or an npm package (`name`, `version`, `integrity`). `needs` lists required plugins
  (`id`, optional `range`) and setup steps in words; `docs` is an optional https documentation
  link. Pictures are `icon`, `cover` and `images`; `videos` names up to three MP4 files (`path`,
  optional `poster`; the marketplace accepts each up to 100 MB). Every file path is relative to
  the listing, and only files the listing names are served (`listingFiles`). Listings never carry
  categories, featured or hidden; those are the marketplace's item record (`itemRecordSchema`).
- **Page** (`bitakit.page@1`, `pageSchema`): what an item's page says and shows, apart from its
  versions: `id`, `title`, `summary`, `icon`, `cover`, `images`, `videos`, `readme` and `docs`,
  exactly the fields a listing has for them (`pageFields`). A publisher changes it without a new
  version; a listing still carries the page its version came with (`listingPage(listing)`).
  `pageFiles(page)` lists the files it names. A page never carries a version, artifact, kind,
  permissions or compatibility: those stay sealed in the listing.
- **Permissions** (`listingPermissionsSchema`): a package's `permissions`, `adds` (what its
  `permissions.ts` declares; apps grant it to roles) and `checks` (what its server operations ask
  of the caller), each `{ resource: [operations] }`; only for npm artifacts. `bitakit build`
  records them in `dist/plugin.permissions.json` (`permissionManifestSchema`);
  `packagePermissions(manifest)` turns that into the field and refuses a record with `unresolved`
  files; `samePermissions(a, b)` compares two. The marketplace fills the field from the package
  and refuses a listing that differs; never write it by hand.
- **Contents of a package** (`contains` of a `bitakit.plugin` listing): the replaceable parts of
  an app the package fills, plus themes and skills. `pluginContents` includes all three.
  Each entry in `pluginParts` names a slot, including the
  frames `layout.app`, `layout.auth`, `layout.error`, `layout.full-page` and the screens
  (`screen.sign-in`, `screen.sign-up`, `screen.not-found`, `screen.error`, ...). `bitakit build`
  records a package's candidates in `dist/plugin.slots.json` (`slotManifestSchema`, the
  `contributions` list). Pass this and the verified `dist/plugin.provides.json` to
  `packageContains(manifest, provides)`. It returns optional skill names and descriptions in
  `skills` and counts in `contains` (`{ id, count }`
  per part, in the parts' order; a record without the list fills nothing) and
  `sameContains(a, b)` compares two. A package that fills `layout.app` is a shell without saying
  so: the marketplace fills the field from the package, suggests categories from it and refuses
  a listing that differs. Never write it by hand.
- `chooseCommand(item)` is the command that chooses such a package in an app
  (`npx bitakit shell use <package>`, with `--all` unless the app's frame is all it fills), or
  `undefined` for an item that fills no part.
- **Product profile** (`bitakit.product@1`, `productSchema`): `id` (= `bitakit.bundle`), name,
  summary, optional homepage and logo, the kinds the product owns, each `<product>.<name>`, and
  optionally its own `plugins` (`productPluginSchema`: `id` as listings name it in `needs.plugins`,
  `name`, optional `summary` and https `docs`; each id once). Item pages show a required plugin by
  that name with its summary and docs link (`RequiredPlugin` in `itemDetail`), else by its id.
- **Kind** (`kindSchema`): `installWay` `in-app` (data the product installs itself, also on a
  shared cloud), `build` (code) or `create` (a whole app to start from), the file `formats` it
  owns and the `contains` ids a listing may count. BitaKit's own kinds are `bitakitKinds`:
  `bitakit.plugin` (build, npm packages; its `contains` ids are `pluginContents`) and
  `bitakit.starter` (create, one archive in `starterFormat`). A product's profile declares only `in-app` and `build` kinds; an app made
  for a product is a `bitakit.starter` that names the product.
- **Item type**: what people see for a kind's install way (`installWays`, ids `installWayIds`):
  `build` is a **Package** (needs installation: code added to the app and built), `in-app` an
  **Instant** (installs while the app runs), `create` a **Starter** (a complete app, created on
  a developer's computer with one command). It is not a field of its own; never store or set it
  apart from the kind.
- **Starter archive** (`starterFormat`, `bitakit.starter@1`): one gzipped tar archive of an app's
  files, paths relative to the project root, as a listing's file artifact. `bitakit publish`
  packs it from the files Git tracks and `create-app --starter <id>` unpacks it. What it may hold
  is one set of rules for everyone who reads one: `starterCheck()` (`add(entry)` per archive
  entry, then `end()`; each answers why the archive is no starter, or nothing) refuses anything
  but files and folders, a path outside the project, what `starterRefusal(path)` names (an
  environment file other than `starterSetupFile`, `.env.example`; `node_modules`; `.git`), more
  than `starterLimits` (20,000 files, 200 MB unpacked) and an archive without a root
  `package.json`. Reading the archive is the caller's part (the module has no Node APIs); a
  marketplace applies the check to every archive handed in and never unpacks or runs one.
  `starterCommand(item)` is the command that creates the app
  (`npm create @bitakit/app@latest <slug> -- --starter <id>`, with `@<version>` for an older one).
- **Install steps**: `installSteps(item)` is the item page's Install dialog as data, for tools
  without a page (an API, an MCP server, a CLI): `type`, `commands` in order, every step in
  words, the `permissions` a package adds (`resource: operation, …`) and its `needs`. A package
  is added with `npmInstallCommand` and set up with `setupCommand`
  (`npx @bitakit/cli@latest setup <name>`; none for a look, a theme or skills that add no
  permission), one that fills replaceable parts is chosen with `chooseCommand`; a starter is created
  with `starterCommand`; an Instant item installs from the Marketplace page of the product's app
  (`productApp`).
- **Curation**: `kindDecisionsSchema` (`approved` / `rejected`; no entry = proposed),
  `categorySchema` (`archived` keeps old references resolvable), `suggestionsSchema`
  (`contains id → category id`), `suggestCategories(contains, map)`, `publisherTrustSchema`
  (`publisher id → official / community`; no entry = community).

A plugin package's listing is not written by hand: `npx bitakit publish` (from `@bitakit/cli`)
writes it from `package.json`, npm and the package's `marketplace/` folder and hands the version
in as a draft; `--dry-run` only prints it. For a version that is published already it hands in
only the folder's changed page. That CLI's `AGENTS.md` has the conventions.

## Check a catalog

`checkCatalog({ products, kindDecisions, categories, suggestions, publisherTrust, items })` takes
records as `{ source, value }` (the source names the record in issues, for example its file path)
and returns `{ catalog, issues }`. It never throws for bad data. It rejects, per record:

- unknown fields and malformed ids, versions, ranges and paths (no `..`, no absolute paths);
- a product declaring another product's kind or a `create` kind, a kind or product declared
  twice, a format owned by two kinds;
- a listing whose kind is unknown or not approved, whose artifact does not match its kind (npm
  only for `build` kinds; a file's format must be one of the kind's formats), whose contents the
  kind does not list, or whose product is unknown, or that names `permissions` for a file
  artifact; a product's kind works only with that product;
- item records naming unknown or archived categories; suggestions with unknown contents or
  inactive categories; duplicate item versions;
- an item's page (`items[].page`, optional) that belongs to another item or uses a path the
  item's versions use for their artifact.

Listings with problems are left out of the resolved catalog; versions are sorted newest first.
An item with a page shows it at every version (`title`, `summary`, `docs` and `files` of cards
and `itemDetail`); an item without one shows the page of the listing. The facts (kind, product,
artifact, needs, permissions) always come from the version's listing.
`jsonSchemas()` returns the record schemas as JSON Schema for tools outside TypeScript.

## The `/v1` API

The marketplace (`defaultMarketplaceUrl`, `https://marketplace.bitakit.app`) serves GET-only JSON
open to every origin: `/v1/products`, `/v1/items` (filters `scope`, `installWay`, `artifact`, `kind`,
`category`, `contains`, `q`, lists comma-separated; from the calling app `product` and
`packages=false`, which leaves packages out of the list and every count; `starters=true`, which
only a marketplace's own pages send, adds starters: an app has no use for another app, so lists
hold none without it) and
`/v1/items/<publisher>/<slug>`
(`?version=`). `apiPaths` builds these paths and `/files/<id>/<version>/<file>` for the files a
listing or the item's page names. `createCatalogClient({ url, fetch? })` reads them without cookies; a failed answer
is a `CatalogRequestError` with `status` and `code` (`NOT_FOUND`, `BAD_REQUEST`, `UNAVAILABLE`,
`INTEGRITY`). `artifact(listing)` returns a file artifact's bytes only when they match its sha256.

The marketplace also serves an MCP server at `/mcp` (Streamable HTTP) for agents choosing a
package: `catalog_search` (items that fit a need in words, best first), `catalog_items`,
`catalog_item`, `catalog_install` (`installSteps` of one version), `catalog_plan` (one plan for
several items in a new app) and `catalog_products` (the products it knows). With a publisher key in
`Authorization: Bearer <key>` (the key of `BITAKIT_MARKETPLACE_TOKEN`; never in the address) it
adds that publisher's tools: `publish_overview`, `publish_items_get`, `publish_submission`,
`publish_submit` and `publish_discard`.

## Shared UI

`@bitakit/marketplace/ui` exports `ItemBrowser` (a filterable list: facets beside the cards,
search, count and clear above them; while nothing narrows it, the featured items lead as banners),
`FeaturedItems`, `SearchField`, `useActiveFilters`, `ItemGrid`, `ItemCard`, `ItemDetail`,
`ItemTypeBadge`, `TrustBadge`, `ProductCard`, `Filters`, `InstallBadge`, `Gallery`,
`PictureViewer`, `ItemIcon`, `ItemCover`, `Monogram`, `MarkdownText` and `fileUrl`. They use `@bitakit/ui/components` and the
app's theme; never restyle them locally. Props are plain data except `ItemDetail`'s `install`,
`uninstall` and `report` controls: `basePath` prefixes item links, `filesBase` is where files load from (`''` on the
marketplace itself, its address in an app). `@bitakit/marketplace/filters` holds the nuqs parsers
of the filter URLs. Cards show the item's type as a badge (`ItemTypeBadge`) and `Filters` has a
facet for installation (`facets.installWays`) and one for files (`facets.artifacts`, `file` or `npm`).
Use `contains=skills` to find packages shipping agent skills. A `matchSource` of `readme` indicates
a documentation-only match. On small screens the same filters open in a Sheet. In an app, `Filters`
leads with a Status facet (`facets.install`: all items, installed, update available) under the
URL key `status` (`statusParser`); the marketplace itself sends no such facet. Facet counts
are secondary `Badge`s. Chips never share one colour (`chip-tones.ts` for the tones the theme
has no variant for): Featured violet, Instant `warning` (amber), Package sky, Installed `success`
with a tick, Update available `default`, Needs setup rose, Not available `outline`.

An empty list is an `Empty` state (the standard one from `@bitakit/ui/components`) with an icon
and a way back: `ItemBrowser` says why (no results for the search, no match for the filters,
nothing installed, everything up to date) and offers Clear filters or Browse all items; while
nothing narrows the list, `empty` is its title. `ItemGrid`'s `empty` is a title (shown with the
marketplace icon) or a whole empty state of the caller's. Never show a bare line of text instead.

`ItemDetail` is laid out like an app store's item page: the icon, the title with the publisher's
trust (`TrustBadge`: Official or Community; cards show only Official) and one Install control at
the head's right edge, a row of key facts, the videos and pictures as a sideways row (`Gallery`:
videos first, each with a play button, playing in place), the README, contents, requirements, a
package's Permissions (one line per resource with what it adds and checks; nothing without a
record) and an Information section (categories, the listing's `docs`, versions, file and checksum or npm
package). `listHref` makes its categories links into that list,
filtered. A picture of the row or the README opens at the size of the screen (`PictureViewer`, the
shared `Dialog` at `size="full"`); never add a second lightbox. `report` is a control at the end
of the Information section (the marketplace's Report a problem) and `related` (`RelatedItems`:
`title`, `items` as cards, optional `href` for "See all") a last section of items like this one,
the first ten in the shared `Carousel`, as many at a time as the row's own width fits (the steps of
`ItemGrid`); none renders without items. Once the head has scrolled
away, a sticky bar of frosted glass (theme colors, inert while hidden) repeats the way back, the
name and the main button, never the "…" menu. READMEs render GitHub's Markdown additions (`remark-gfm`: tables,
task lists, strikethrough); a wide table scrolls sideways. Every item has one main button that follows the install state – Install, Update to the
newer version, or Uninstall once it is installed and current – never a split button, and the
rarer actions in a "…" menu at its left (an outline icon button, shown only with an entry): a
package's button opens its steps (the npm and the setup command, who may use what it adds in the
app's `roles.ts`, then a build) and its menu copies the command or opens npm; an Instant item's
button is `install`, the app's own button for all three states, when given, else a dialog with
the steps in the product's app, and its menu offers `download`. A Starter's button is Install: it
opens the command that creates the app (`starterCommand`) with what follows (its questions, the
start command), and its menu copies the command or offers the archive (`download`); its facts
read "A new app" and, without a product, "On its own". While the button reads Update, a
`removable` item's menu ends with Uninstall (a package's opens the steps, an Instant item's is
`uninstall`, the app's own menu entry). An installed item says so beside its publisher line
(`InstalledMark`). Never put a second primary button beside the main one. An item without a
picture has a text card and no Preview section or automatic banner. Cards show complete covers.
A gallery leads with screenshots when available. `CoverPlaceholder` remains available for custom hosts. Docs links open in a new tab. A
README shows only pictures its listing names (`cover`, `images`); other images render as their alt
text. Code in a README or a steps dialog is a `CodeBlock` (`code-block.tsx`, highlighted by
`highlight.ts` with lowlight and a fixed set of languages, colors as utility classes with dark
variants); never a bare `<pre>`. The steps dialogs are one `Stepper` of steps with a title, a text
and a command; keep new steps in that shape.

## In-app plugin

Installing the package adds the plugin `marketplace` to an app:

- pages `/marketplace` and `/marketplace/<publisher>/<slug>`;
- the Action `marketplace.open` (Shop5 icon, `href: '/marketplace'`) with no placement of its own:
  the host places it, for example in a navigation slot or with `useAction('marketplace.open')`.
  Its `badge` is the number of items with an update (`state.updates.count`; none at 0) and its
  `tooltip` says so ("2 updates available");
- the Actions `marketplace.install` and `marketplace.uninstall` (asks first), visible only when
  the operations are served;
- the client service `marketplace.browse` (`state`, `served`, `url`, `list`, `item`, `install`,
  `uninstall`, `download`, `checkUpdates`);
- the provider `marketplace.updates` (`ui/providers/updates.tsx`): once the app runs, it hands the
  app's packages (`inventoryPackages` of the runtime inventory) to `checkUpdates`, which loads the
  list once and counts the items with an update into `state.updates` (`{ count, status }`):
  packages by version, Instant items from the served install state (browse-only: packages only,
  read with `installWay=build`). It counts again when the packages, the signed-in person or the
  active organization (`auth` snapshot) change, and after `install` and `uninstall`. Services
  cannot read the inventory, so this provider is the one bridge; never count or keep installed
  items elsewhere;
- the config `catalog.url`: the marketplace's address, `catalog.packages` (default `true`):
  `false` leaves packages out of the lists, for an app whose people cannot build it, such as a
  shared cloud (their pages still open by address), and `catalog.updates` (default `true`):
  `false` turns the update count, its one list request and the badge off;
- server services `marketplace.catalog` and `marketplace.installers`, and the operations
  `marketplace.items`, `marketplace.item`, `marketplace.install` and `marketplace.uninstall`
  (`access: 'organization'`). `marketplace.items` answers `facets.install` and takes `status`
  (`installed` or `update`) to list only those items.

The app's product is `application.bundle` (`bitakit.bundle` in `package.json`) and whether
packages show is `catalog.packages`, never the caller's input; lists show that product's items and
items for every BitaKit app. It needs
`@bitakit/core` 0.3.6 (`application` in services and operations), `@bitakit/ui` 0.3.4
(`ButtonGroup`, `InputGroup`, `Empty`, `PageHeader`'s `icon`) and `@bitakit/discovery` 0.3.4, which writes the bundle into the generated server
file; with an older discovery the bundle is missing and lists span every product. The update
badge needs `@bitakit/core` 0.3.7 (the Action `badge` field) and a renderer that shows it
(Shell 0.3.3, or `ActionBadge` from `@bitakit/ui` 0.3.4); older versions simply show no badge.

```ts
// bitakit.config.ts
export default defineBitaKit({
  configOverrides: { marketplace: { catalog: { url: 'https://marketplace.bitakit.app' } } },
  server: { publish: ['marketplace.*'] }, // needs the requestContext provider and /api/rpc
});
```

- **Served** (`server.publish` lists the operations): pages read through the app's server, show
  this organization's install state and install, update or uninstall through the installers (one
  button: Install, Update to a newer version, or Uninstall).
- **Browse-only** (nothing published): pages read the public API from the browser; Install
  explains the steps and the "…" menu offers the file. `install` and `uninstall` reject and Instant
  items have no install state.
- **Starters** are in no list of an app (`marketplace.items` and the browse-only list never ask
  for them); a starter's page opened by address says that it is a new app and shows its command.
- **Packages** are recognized in both modes where the app runs: the pages match the runtime
  inventory's package names and versions (`useRuntimeInventory({ live: false })`,
  `inventoryPackages`) against the items' npm artifacts (`withPackageState`; cards carry
  `package`), and `installedView` adds the Status facet and filter. The server cannot know the
  app's packages, so `marketplace.items` counts only what installers report. The inventory is
  always read with `{ live: false }` here: packages are declarations, and the updates provider is
  mounted for the whole app, where the full reader would build the whole inventory again on every
  start-up event.
- To leave the plugin out of an app, set `packages: { '@bitakit/marketplace': false }`.

## Installers

The marketplace plugin never reads a product's format. The plugin that owns a kind adds one file
under `server/contributions/marketplace-installers/<name>.ts`:

```ts
import { defineMarketplaceInstaller } from '@bitakit/marketplace';

export default defineMarketplaceInstaller({
  kind: 'knightcms.template',
  installed: ({ ctx, services }) => services.templates.fromMarketplace(ctx.organization.id),
  check: (listing, { services }) =>
    services.mail.ready() ? undefined : { state: 'needs', reasons: ['A mail sender'] },
  install: async ({ listing, file }, { ctx, services }) => {
    const template = await services.templates.import(file!, ctx);
    return { href: `/templates/${template.id}`, message: `${listing.title} is installed.` };
  },
  uninstall: async ({ id }, { ctx, services }) => {
    await services.templates.removeFromMarketplace(id, ctx);
    return { message: 'The template is removed.' };
  },
});
```

- `kind` and `install` are required; one installer per kind across the app (a second one fails
  at start). A file may export one installer or a record of them; any other export there fails
  discovery.
- `installed(context)` lists `{ id, version }` from the marketplace this organization has; it
  drives `installed` and `update` (semver). For a different installed version read
  `install.installed` before falling back to the listing version. The host checks availability
  and supplies the reason beside a disabled Install button.
- `check(listing, context)` runs only for items not installed yet; return nothing for
  `installable`, or `{ state: 'needs', reasons }` / `{ state: 'unavailable', reason }`.
- `install({ listing, file }, context)` gets the listing and the checked artifact bytes from the
  marketplace, never from the caller. Check the person's permission here (`ctx.can(...)`); throw
  an `OperationError` to refuse. Return `{ href?, message? }`.
- `uninstall(item, context)` is optional and needs `installed`: it removes an item `installed`
  reports (`{ id, version }`), also one the catalog no longer lists, and makes its items
  `removable`. Check the person's permission here and throw an `OperationError` to refuse. Return
  `{ href?, message? }`. Without it the page offers no Uninstall for that kind.
- Items of a kind without an installer, `build` kinds (packages) and `create` kinds (starters)
  are `unavailable`; the shared UI shows a package's or starter's type and command instead of
  that state.

## Rules

- Keep the format the only shared contract: a product's own format stays with the product; the
  marketplace never parses it.
- Never set an item's kind by hand; it follows the artifact.
- Store categories and curation on the marketplace's item record, never in a listing.
- A publisher's trust belongs to the marketplace (`publisherTrust`, by the item id's prefix);
  listings never carry it. Cards and answers show it as `trust`: the shared UI marks official
  items with a badge and names both levels on the item page.
- Read the catalog through `marketplace.browse` or `createCatalogClient`; do not fetch `/v1` by
  hand or keep a second copy of its state.
- Add an installer for a new kind in the owning plugin's folder; never change the marketplace
  plugin for a product's format.

## Extension authoring

An authenticated host can replace the default sign-in prompt with
`ui/slots/marketplace.signed-out.tsx`. The single slot handles a missing session and
UNAUTHORIZED operations. Public browsing stays available. A forbidden operation is a
permission error. Cards and search use `extensions` from the verified npm build when present.
