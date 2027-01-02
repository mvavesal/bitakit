# @bitakit/marketplace

## 0.3.20

### Patch Changes

- 1f60dad: The install steps set a package up with `npx @bitakit/cli@latest setup <name>`, so they also work in an app whose own CLI is older than the `setup` command. The app's CLI stays as it is.
- Updated dependencies [1f60dad]
  - @bitakit/marketplace-format@0.3.7

## 0.3.19

### Patch Changes

- 079f607: An app with many plugins starts much faster in the browser. Until now every step of the start (a plugin getting ready, an Action registered, a contribution attached) compared names with every registered name and computed every slot and every attachment again, so twice the plugins took about seven times as long: 80 plugins needed 2.7 s of script time before the first screen could load its data. Now a name is looked up directly, the slot registry computes only what a change touched, and the same 80 plugins start in about 25 ms (160 plugins: 23 s before, 0.1 s now). Reading whether a plugin is ready and reading a slot no longer cost more in a larger app. The runtime controller, through which every React app starts, published its snapshot by comparing every plugin with every other one on each lifecycle change; it looks each plugin up directly now and keeps the entry of a plugin that did not change. Taken alone, on top of the changes above, that comparison made a start with 320 plugins take 2.2 s through the controller; it takes 0.1 s now, about two thirds more than the bare runtime. The slot registry stays in step in two rare moments it now handles on purpose: an Action shown under another spelling of its ID leaves its slot the moment the Action loses its name, and a slot that is declared again takes up an attachment that was made while its earlier declaration was being removed.

  `useRuntimeInventory({ live: false })` and `observeRuntimeInventory(runtime, { live: false })` read the declarations alone: `live` stays `null` and the snapshot changes when plugins are added, removed or switched, not on every event of the start. The marketplace's updates provider, which is mounted for the whole app, reads the inventory this way; before, it rebuilt the whole inventory on each of those events. The marketplace gets this with `@bitakit/ui` 0.3.11 or newer; with an older one it reads the full inventory as before.

## 0.3.18

### Patch Changes

- 5fa1e3e: The app skill sends every package search to the marketplace and lists all catalog tools, as the marketplace package's guide now does. The publishing guide says which publisher must be chosen before a terminal sign-in is confirmed, and how a page draft is submitted and shown.
- Updated dependencies [5fa1e3e]
  - @bitakit/marketplace-format@0.3.6

## 0.3.17

### Patch Changes

- 768b5bf: The install steps of a package name `npx bitakit setup <package>` after the npm command (`setupCommand`), and ask who may use it instead of asking to write the permissions by hand.
- Updated dependencies [768b5bf]
  - @bitakit/marketplace-format@0.3.5

## 0.3.16

### Patch Changes

- c4885b1: Preserve client, server and shared contributions in packed plugins. Discover provider-owned generators through bitakit add --list, check local packages with bitakit test, and search or plan from the CLI. Publish extension metadata for people and agents. Add Email Designer templates, shared blocks and brand styles and Workflows step and trigger examples. Offer a replaceable sign-in prompt on protected Marketplace routes after sign-out or session expiry. Give listing descriptions the full column and show an icon for every skill and extension.
- Updated dependencies [c4885b1]
  - @bitakit/marketplace-format@0.3.4

## 0.3.15

### Patch Changes

- f922f0d: Expose verified agent skills in marketplace listings and bundle skills for workflows, email design and billing. Filter files independently of installation, preserve complete previews, and show actual installed versions, prerequisites and availability.
- Updated dependencies [f922f0d]
  - @bitakit/marketplace-format@0.3.3

## 0.3.14

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.13

### Patch Changes

- 9f9aba4: The update count is not requested while nobody is signed in: an app that serves the marketplace's operations
  refused that request on every sign-in page (401). Browse-only apps count as before.

## 0.3.12

### Patch Changes

- dc08a39: READMEs read better: code blocks are highlighted by their language, show its name and have a Copy button, in the theme's radius; tables sit in a rounded frame; GitHub's `> [!NOTE]` notes render as callouts; headings get GitHub's ids so `#section` links work; links to other sites open in a new tab and relative links to the listing's own files work. The install, update and uninstall dialogs are a wider vertical stepper with numbered steps and highlighted commands to copy.
- Updated dependencies [4ad2c4f]
  - @bitakit/marketplace-format@0.3.2

## 0.3.11

### Patch Changes

- b6cff40: The item page's Publisher fact links to the publisher's page too (`publisherHref`), like its name in the head and
  in Information.

## 0.3.10

### Patch Changes

- 14669f7: Publisher pages: `/v1/items?publisher=` lists one publisher's items and `/v1/publishers/<id>` reads its
  profile (`PublisherProfile`: name, logo, trust, bio, website, item count; `client.publisher`, operation
  `marketplace.publisher`). `ItemDetail` takes `more` (a "More from …" row of the publisher's other items)
  and `publisherHref` (the publisher's name links to its page); `PublisherHead` draws a publisher page's
  head. Apps get `/marketplace/<publisher>`, and their item pages show the publisher's other items.

## 0.3.9

### Patch Changes

- ed0f617: The format (listings, pages, products, kinds, curation, starter rules, install steps) moved to the new `@bitakit/marketplace-format`, which this package depends on and re-exports: every existing import from `@bitakit/marketplace` keeps working.
- c84d957: Re-exports `copySkillsCommand`, and the `bitakit.plugin` kind now also counts `skills`, the agent skills a package ships, so a catalog accepts, shows and filters listings that contain skills.
- 808a60e: Re-exports `pluginContents`: the `bitakit.plugin` kind now also counts `themes`, the themes a package ships, so a catalog accepts, shows and filters listings that contain themes.
- Updated dependencies [7610f8d]
- Updated dependencies [ed0f617]
- Updated dependencies [c84d957]
- Updated dependencies [808a60e]
  - @bitakit/marketplace-format@0.3.1

## 0.3.8

### Patch Changes

- 116d716: Item pages: the related row shows as many cards as its own width fits, like `ItemGrid` (one, two
  from 32rem, three from 56rem), so beside a sidebar the cards no longer shrink until their names
  are cut off. Both sideways rows (related items and the preview) leave room for a card's border,
  focus ring and shadow at their edges, so the first and last card are no longer cut while they
  still line up with the column. The way back at the top sits on the text's edge instead of
  indented by its icon's padding.

## 0.3.7

### Patch Changes

- 596fba7: Item pages: a picture of the preview row or the README opens at the size of the screen
  (`PictureViewer`, on the shared `Dialog`'s new `size="full"`), with the other pictures an arrow
  away, and closing it returns focus to the picture that opened it; the preview row shows each
  picture whole instead of cropping it. READMEs render GitHub's Markdown additions such as tables.
  `ItemDetail` takes `report`, a control at the end of the Information section, and `related`, a
  last section with up to ten cards of items like this one in a row that scrolls sideways, and
  "See all". Once the head has scrolled away, a bar of frosted glass stays at the top with the way
  back, the item's name and its main button. Every `Carousel` moves with the mouse wheel and
  trackpad along its axis (Embla's wheel gestures plugin).

## 0.3.6

### Patch Changes

- c6b0819: `installSteps(item)` returns an item's install steps as data (commands and steps in order, the
  permissions a package adds and what it needs), for an API, an MCP server or a CLI; the item page
  uses the same helpers. An Instant item's dialog no longer says "your your BitaKit app app".

## 0.3.5

### Patch Changes

- c3e5a55: Marketplace item page: one main button that follows the install state (Install, Update, or Uninstall once the item is installed and current) instead of the split button; the rarer actions (Download file, a package's npm command and page, Uninstall beside Update) sit in a "…" menu at its left. An installed item says so beside its publisher line. The Community badge is a soft tint of the app's colour and the Installed badge is green. An item without a picture shows a generic parcel illustration (`CoverPlaceholder`, exported from `@bitakit/marketplace/ui`) on its card, and README headings stay below the page's section titles with a readable line length.

  The item page shows what must be there first ("Requirements": needed plugins, what the app still misses) and the listing's setup steps ("Setup", numbered when there are several) as two sections, each one column at the README's line length with the text centred beside its tile. Each chip has its own soft colour, so no two kinds look alike on a card: Featured violet, Instant amber (the central `warning` tint), Package sky, Installed green with a tick, Update available the app's colour, Needs setup rose (`chip-tones.ts`). The placeholder sits on a warm, subtle gradient: the front parcel takes the app's colour, two same-size warm parcels stand behind it.

## 0.3.4

### Patch Changes

- d447fc4: New record `bitakit.page@1` (`pageSchema`, `pageFields`, `listingPage`, `pageFiles`): an item's page (title,
  summary, text, icon, cover, pictures, videos, documentation link), which its publisher can change without a
  new version. A listing keeps the same fields as the page its version came with. `checkCatalog` takes an
  optional `page` per item and checks it; cards and `itemDetail` show an item's own page at every version, and
  the newest listing's page for an item without one. `jsonSchemas()` includes `page`. Stored listings and the
  `/v1` answers keep their shape.
- a820393: A plugin package's listing says which replaceable parts of an app it fills. The kind `bitakit.plugin` lists
  the parts as its `contains` ids (`pluginParts`: `layout.app`, `layout.auth`, the screens of `@bitakit/shell`
  and the sign-in screens of `@bitakit/better-auth-ui`), and `packageContains` reads a package's
  `dist/plugin.slots.json` (`slotManifestSchema`) into a listing's `contains`; `sameContains` compares two.
  Nobody writes it by hand: a marketplace reads it from the published package.

  The Install dialog of such an item gains the step "Choose it for your app" with the command
  (`chooseCommand(item)`: `npx bitakit shell use <package>`, with `--all` when the package fills more than
  the app's frame), and the Uninstall dialog asks to remove its entries from `choose`.

- 92bbac4: The README and the agent guide say how a plugin package gets its listing: `npx bitakit publish` writes it
  from the package and its `marketplace/` folder. No code change.
- f6d9400: New item type **Starter**: a complete app people create with one command and continue in their own code.
  It is a third install way, `create`, beside `build` (Package) and `in-app` (Instant), with BitaKit's own
  kind `bitakit.starter` and the artifact format `bitakit.starter@1` (`starterFormat`): one gzipped tar
  archive of the app's files. A product profile cannot declare a `create` kind; an app made for a product is
  a `bitakit.starter` that names the product.
  - `starterCheck()`, `starterLimits`, `starterRefusal` and `starterSetupFile` are the rules about what such
    an archive may hold (only files and folders inside the project, no environment file but `.env.example`,
    no `node_modules` or `.git`, a root `package.json`, at most 20,000 files and 200 MB unpacked), for every
    program that reads one.
  - `starterCommand(item)` writes the command that creates the app
    (`npm create @bitakit/app@latest <slug> -- --starter <id>`). `ItemDetail` shows it as the Install of a
    starter, with "Copy create command" in its menu; cards and the Type facet show the Starter badge.
  - Lists hold starters only for the new filter `starters: true` (`/v1/items?starters=true`), which a
    marketplace's own pages send. The in-app plugin never asks for them, so an app's marketplace and
    clients released before starters list none; a starter's page opened in an app says that it is a new app.
  - A long command in the Install dialog now wraps inside the dialog instead of being cut off.

- af4076b: Marketplace: a featured item's mark on its card is gold with a star (the `warning` Badge) instead of the grey one. Uninstall and the other delete controls use the simple bin icon (`Trash2`) instead of the patterned basket.

## 0.3.3

### Patch Changes

- 7f3bb34: Show every item's type: a Package (`build` kind, code that needs installation) or Instant
  (`in-app` kind, installed while the app runs). Cards carry an `ItemTypeBadge`, lists
  filter and count by type (`installWay`, `facets.installWays`) and search finds the type's name;
  `installWays` and `installWayIds` export the labels and ids. A package shows its npm command
  instead of a "Not available here" state. The new config `catalog.packages: false` leaves packages
  out of an app's lists, for apps whose people cannot build them such as a shared cloud; `/v1/items`
  takes it as `packages=false`.

  The item page is laid out like an app store's: the icon, the title with the publisher's trust
  (`TrustBadge`, Official or Community) and one Install control in its head, a row of key facts,
  the pictures as a sideways row (`Gallery`), then the README, contents, requirements and an
  Information section. Install is the main action of every item, a split button: a package's opens
  its install steps, an Instant item's installs through the app's control (`install`) or explains
  the steps, and its menu offers the file download or the npm command and page. Product ranges read
  as versions (`0.1.0 – 0.x`), and the new `listHref` prop links categories to the filtered list.
  `ItemBrowser` leads with the featured items as banners (`FeaturedItems`) while nothing narrows the
  list. The package now needs `@bitakit/ui` 0.3.4 (`ButtonGroup`).

  Listings may name up to three MP4 `videos` (`path`, optional `poster`), served like pictures
  (`listingFiles`) and shown first in the item page's preview row with a play button; they play in
  place and pause when scrolled away.

  Products may name their own plugins in the profile (`plugins`: `id`, `name`, optional `summary`
  and https `docs`), so an item's requirements show names, summaries and documentation links
  (`RequiredPlugin`); listings take an optional https `docs` link, shown in the item's Information.

  A package's listing may carry `permissions` (`adds`, `checks`), read from its build rather than
  written by hand: `packagePermissions` turns the `dist/plugin.permissions.json` that `bitakit build`
  records into the field (refusing a record with unresolved files), `samePermissions` compares
  two, and `permissionManifestSchema` describes the file. A file artifact with `permissions` is a
  catalog problem. The item page shows a Permissions section, and a package's install steps say to
  grant the permissions it adds to roles in the app's `roles.ts`.

  The list's filters are divided into groups (`FieldSeparator`), its search field shows a search
  icon (`InputGroup`, @bitakit/ui 0.3.4), and the count and Clear filters sit at the right edge.

  Items can be uninstalled: installers may add `uninstall(item, context)`, which makes their
  installed items `removable`, and the new operation and Action `marketplace.uninstall` (it asks
  first) remove an item through it, also one the catalog no longer lists; `marketplace.browse` has
  `uninstall`. The in-app pages recognize the app's own packages from the runtime inventory
  (`inventoryPackages`, `withPackageState`; cards carry `package`), so a package reads Installed or
  Update to the newer version, and its Uninstall shows the steps to remove it. A Status filter
  (`facets.install`, URL key `status`, `statusParser`, `installedView`) narrows an app's list to
  installed items or those with an update; `marketplace.items` takes `status` too.

  Empty lists show an `Empty` state with an icon that says why (no results for the search, no match
  for the filters, nothing installed, everything up to date) and offers Clear filters or Browse all
  items; `ItemGrid`'s `empty` also takes a whole empty state. `useActiveFilters` also returns
  `narrowed`, `query` and `status`. Facet counts are secondary badges, Clear filters has an icon,
  and the in-app page has the marketplace icon in its header and an error state with Try again.
  The package now also needs `Empty` and `PageHeader`'s `icon` from `@bitakit/ui` 0.3.4.

- 8187dde: `marketplace.open` shows how many items have an update as its badge ("Marketplace 2", with
  "2 updates available" as its hint) wherever the host places it. The provider
  `marketplace.updates` hands the app's packages from its runtime inventory to the new
  `marketplace.browse.checkUpdates`, which loads the list once and counts packages with a newer
  version and, with the operations published, Instant items with an update into
  `state.updates` (`{ count, status }`). It counts again after an install or uninstall and when
  the signed-in person or the active organization changes. The new config
  `catalog.updates: false` turns the count, its request and the badge off. The badge needs
  `@bitakit/core` 0.3.7 and a renderer that shows Action badges.

## 0.3.2

### Patch Changes

- a294e06: Add the Marketplace preview card to the package README.

## 0.3.1

### Patch Changes

- 6cb0910: New package `@bitakit/marketplace`: the BitaKit marketplace's shared parts.
  - The format: `listingSchema` (`bitakit.listing@1`, one immutable item version with its product and range, contents, needs, pictures and a file or npm artifact), `productSchema` (`bitakit.product@1`, a product's profile with the kinds it owns), `kindSchema` with `bitakitKinds`, and the super admin's records (`kindDecisionsSchema`, `categorySchema`, `suggestionsSchema`, `itemRecordSchema`, `publisherTrustSchema`: official or community publishers). `checkCatalog(input)` validates every record and the references between them and returns the resolved catalog with its issues; `jsonSchemas()` exports the records as JSON Schema.
  - The read-only `/v1` API: `apiPaths`, its answer types and `createCatalogClient`, which reads without credentials and checks file artifacts against their sha256. `@bitakit/marketplace/filters` holds the nuqs parsers of the filter URLs.
  - Item cards and answers carry their publisher's `trust` (`official` or `community`, the default).
  - The shared UI in `@bitakit/marketplace/ui`: item cards and grid (official items marked with a badge), the item page with a picture gallery, product cards, filters and README text, on `@bitakit/ui/components`.
  - The in-app plugin `marketplace`: pages under `/marketplace`, the Actions `marketplace.open` and `marketplace.install`, the `marketplace.browse` service and the `catalog.url` config. Published operations (`server.publish: ['marketplace.*']`) show the organization's install state and install through `defineMarketplaceInstaller` contributions of the plugin that owns a kind; without them the pages read the public API and offer downloads.
