# @bitakit/marketplace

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
