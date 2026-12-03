# @bitakit/marketplace — guide for agents

> For agents building an app with this package (it ships in `node_modules/@bitakit/marketplace`).
> To change the package itself, follow the repository's own AGENTS.md instead.

The BitaKit marketplace, one catalog for every BitaKit app: its format and catalog check, its
read-only `/v1` API with a client, the shared marketplace UI and the in-app plugin `marketplace`
that shows the catalog in an app and installs products through installers of other plugins.

## Two nouns

- An **app** is what gets extended, such as KnightCMS. Its id is its `bitakit.bundle`; its profile
  (`bitakit.app@1`) declares the kinds it accepts.
- A **product** is what a publisher offers for an app, or for every BitaKit app: a theme, a
  template, a plugin. Its id is `<publisher>/<slug>`; each version is one listing
  (`bitakit.listing@1`).

Never call an app a product, or a product an item.

## Three layers

| Layer    | What it says                               | Who sets it                                                             |
| -------- | ------------------------------------------ | ----------------------------------------------------------------------- |
| Facts    | App and range, version, artifact, contents | Read from the product; written once per version                         |
| Kind     | What the product is (`knightcms.template`) | Follows from the artifact; apps declare kinds, the super admin approves |
| Category | The topic (`email`)                        | One list for all apps, owned by the super admin                         |

## Records

- **Listing** (`bitakit.listing@1`, `listingSchema`): one product version. `id` is
  `<publisher>/<slug>`, `version` semver, `app.id` the app's `bitakit.bundle` or `*` for
  every BitaKit app, `app.range` a semver range. `artifact` is a file (`path`, `format`,
  `sha256`) or an npm package (`name`, `version`, `integrity`). Listings never carry categories,
  featured or hidden; those are the marketplace's product record (`productRecordSchema`).
- **App profile** (`bitakit.app@1`, `appSchema`): `id` (= `bitakit.bundle`), name,
  summary, optional homepage and logo, and the kinds the app owns, each `<app>.<name>`.
- **Kind** (`kindSchema`): `installWay` `in-app` (data the app installs itself, also on a
  shared cloud) or `build` (code), the file `formats` it owns and the `contains` ids a listing may
  count. BitaKit's own kinds are `bitakitKinds` (`bitakit.plugin`, build, npm packages).
- **Curation**: `kindDecisionsSchema` (`approved` / `rejected`; no entry = proposed),
  `categorySchema` (`archived` keeps old references resolvable), `suggestionsSchema`
  (`contains id → category id`), `suggestCategories(contains, map)`, `publisherTrustSchema`
  (`publisher id → official / community`; no entry = community).

## Check a catalog

`checkCatalog({ apps, kindDecisions, categories, suggestions, publisherTrust, products })` takes
records as `{ source, value }` (the source names the record in issues, for example its file path)
and returns `{ catalog, issues }`. It never throws for bad data. It rejects, per record:

- unknown fields and malformed ids, versions, ranges and paths (no `..`, no absolute paths);
- an app declaring another app's kind, a kind or app declared twice, a format owned
  by two kinds;
- a listing whose kind is unknown or not approved, whose artifact does not match its kind (npm
  only for `build` kinds; a file's format must be one of the kind's formats), whose contents the
  kind does not list, or whose app is unknown; an app's kind works only with that app;
- product records naming unknown or archived categories; suggestions with unknown contents or
  inactive categories; duplicate product versions.

Listings with problems are left out of the resolved catalog; versions are sorted newest first.
`jsonSchemas()` returns the record schemas as JSON Schema for tools outside TypeScript.

## The `/v1` API

The marketplace (`defaultMarketplaceUrl`, `https://marketplace.bitakit.app`) serves GET-only JSON
open to every origin: `/v1/apps`, `/v1/products` (filters `app`, `scope`, `kind`,
`category`, `contains`, `q`; lists comma-separated) and `/v1/products/<publisher>/<slug>`
(`?version=`). `apiPaths` builds these paths and `/files/<id>/<version>/<file>` for the files a
listing names. `createCatalogClient({ url, fetch? })` reads them without cookies; a failed answer
is a `CatalogRequestError` with `status` and `code` (`NOT_FOUND`, `BAD_REQUEST`, `UNAVAILABLE`,
`INTEGRITY`). `artifact(listing)` returns a file artifact's bytes only when they match its sha256.

## Shared UI

`@bitakit/marketplace/ui` exports `ProductBrowser` (a filterable list: facets beside the cards,
search, count and clear above them), `SearchField`, `useActiveFilters`, `ProductGrid`, `ProductCard`, `ProductDetail`, `AppCard`, `Filters`,
`InstallBadge`, `Gallery`, `ProductIcon`, `ProductCover`, `Monogram`, `MarkdownText` and `fileUrl`. They
use `@bitakit/ui/components` and the app's theme; never restyle them locally. Props are plain data
except `ProductDetail`'s `install` control: `basePath` prefixes product links, `filesBase` is where files
load from (`''` on the marketplace itself, its address in an app). `@bitakit/marketplace/filters`
holds the nuqs parsers of the filter URLs. A README shows only pictures its listing names
(`cover`, `images`); other images render as their alt text.

## In-app plugin

Installing the package adds the plugin `marketplace` to an app:

- pages `/marketplace` and `/marketplace/<publisher>/<slug>`;
- the Action `marketplace.open` (Shop5 icon, `href: '/marketplace'`) with no placement of its own:
  the host places it, for example in a navigation slot or with `useAction('marketplace.open')`;
- the Action `marketplace.install`, visible only when the operations are served;
- the client service `marketplace.browse` (`state`, `served`, `url`, `list`, `product`, `install`,
  `download`);
- the config `catalog.url`: the marketplace's address;
- server services `marketplace.catalog` and `marketplace.installers`, and the operations
  `marketplace.products`, `marketplace.product` and `marketplace.install` (`access: 'organization'`).

The app's id is `application.bundle` (`bitakit.bundle` in `package.json`), never the
caller's input; lists show its products and products for every BitaKit app. It needs
`@bitakit/core` 0.3.6 (`application` in services and operations) and `@bitakit/discovery` 0.3.4,
which writes the bundle into the generated server file; with an older discovery the bundle is
missing and lists span every app.

```ts
// bitakit.config.ts
export default defineBitaKit({
  configOverrides: { marketplace: { catalog: { url: 'https://marketplace.bitakit.app' } } },
  server: { publish: ['marketplace.*'] }, // needs the requestContext provider and /api/rpc
});
```

- **Served** (`server.publish` lists the operations): pages read through the app's server, show
  this organization's install state and install.
- **Browse-only** (nothing published): pages read the public API from the browser and offer the
  file as a download; `install` rejects and there is no install state.
- To leave the plugin out of an app, set `packages: { '@bitakit/marketplace': false }`.

## Installers

The marketplace plugin never reads an app's format. The plugin that owns a kind adds one file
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
});
```

- `kind` and `install` are required; one installer per kind across the app (a second one fails
  at start). A file may export one installer or a record of them; any other export there fails
  discovery.
- `installed(context)` lists `{ id, version }` from the marketplace this organization has; it
  drives `installed` and `update` (semver).
- `check(listing, context)` runs only for products not installed yet; return nothing for
  `installable`, or `{ state: 'needs', reasons }` / `{ state: 'unavailable', reason }`.
- `install({ listing, file }, context)` gets the listing and the checked artifact bytes from the
  marketplace, never from the caller. Check the person's permission here (`ctx.can(...)`); throw
  an `OperationError` to refuse. Return `{ href?, message? }`.
- Products of a kind without an installer, and `build` kinds (code), are `unavailable`.

## Rules

- Keep the format the only shared contract: an app's own format stays with the app; the
  marketplace never parses it.
- Never set a product's kind by hand; it follows the artifact.
- Store categories and curation on the marketplace's product record, never in a listing.
- A publisher's trust belongs to the marketplace (`publisherTrust`, by the product id's prefix);
  listings never carry it. Cards and answers show it as `trust`: the shared UI marks official
  products with a badge and names both levels on the product page.
- Read the catalog through `marketplace.browse` or `createCatalogClient`; do not fetch `/v1` by
  hand or keep a second copy of its state.
- Add an installer for a new kind in the owning plugin's folder; never change the marketplace
  plugin for an app's format.
