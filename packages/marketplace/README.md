# @bitakit/marketplace

![BitaKit Marketplace. Browse and install add-ons.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/marketplace.webp)

The BitaKit marketplace: one catalog for every BitaKit product. This package holds everything the
marketplace's parts share:

- the **format**: the records of a catalog and one check of a whole catalog (headless, zod and
  semver only);
- the read-only **`/v1` API**: its paths, answers and a client;
- the **shared UI**: item cards, the item page with its picture gallery, filters;
- the **in-app plugin**: an app's `/marketplace` page and the installs into the app.

## Format

```ts
import { checkCatalog, listingSchema } from '@bitakit/marketplace';

const listing = listingSchema.parse(json); // one item version, bitakit.listing@1
const { catalog, issues } = checkCatalog({
  products,
  kindDecisions,
  categories,
  suggestions,
  publisherTrust,
  items,
});
```

| Record                   | Owner                         | Schema                 |
| ------------------------ | ----------------------------- | ---------------------- |
| Listing, one per version | Publisher; never changes      | `listingSchema`        |
| Product profile          | The product's repository      | `productSchema`        |
| Kind                     | Declared in a product profile | `kindSchema`           |
| Kind decisions           | Marketplace super admin       | `kindDecisionsSchema`  |
| Categories               | Marketplace super admin       | `categorySchema`       |
| Suggestion map           | Marketplace super admin       | `suggestionsSchema`    |
| Publisher trust          | Marketplace super admin       | `publisherTrustSchema` |
| Item record              | Marketplace (curation)        | `itemRecordSchema`     |

A listing names its pictures: `icon`, `cover` and `images` (paths next to it). Cards show the cover
(else the first image, else a placeholder); the item page shows them as a gallery.

## The `/v1` API

The marketplace serves GET-only JSON, open to every origin and cacheable:

| Path                                  | Answer                                  |
| ------------------------------------- | --------------------------------------- |
| `/v1/products`                        | `ProductsAnswer`                        |
| `/v1/items?product=&scope=&kind=&...` | `ItemsAnswer` (filters as in `filters`) |
| `/v1/items/<publisher>/<slug>`        | `ItemAnswer` (`?version=` for an older) |
| `/files/<id>/<version>/<file>`        | A file the listing names, nothing else  |

Errors are `{ "error": { "code": "NOT_FOUND" | "BAD_REQUEST", "message" } }` with 404 or 400.

```ts
import { createCatalogClient } from '@bitakit/marketplace';

const marketplace = createCatalogClient({ url: 'https://marketplace.bitakit.app' });
const { items } = await marketplace.items({ product: 'knightcms', category: ['email'] });
const item = await marketplace.item('knightcms/shop-returns');
const bytes = await marketplace.artifact(item.listing); // checked against its sha256
```

The client never sends cookies; a failed answer is a `CatalogRequestError` (`status`, `code`).

## Shared UI

`@bitakit/marketplace/ui` renders the marketplace with the app's theme (`@bitakit/ui/components`):
`ItemBrowser` (filters beside the cards, search and count above them), `SearchField`, `ItemGrid`, `ItemCard`, `ItemDetail`, `ProductCard`, `Filters`, `Gallery`, `ItemIcon`,
`ItemCover`, `MarkdownText` and `fileUrl`. Every prop is plain data, so a server page can render
them; `basePath` prefixes item links and `filesBase` is where files load from (`''` on the
marketplace itself, its address in an app). `@bitakit/marketplace/filters` holds the nuqs parsers of
the filter URLs. Apps discover `styles.css` (the typography of READMEs) automatically; a host that
renders the components without the plugin imports `@bitakit/marketplace/styles.css`.

## In-app plugin

Installing the package adds the plugin `marketplace` to an app:

- pages `/marketplace` and `/marketplace/<publisher>/<slug>`;
- `marketplace.open` (Shop5 icon, no placement of its own: the host places it) and
  `marketplace.install`;
- the client service `marketplace.browse`, and on the server `marketplace.catalog` and
  `marketplace.installers`;
- server operations `marketplace.items`, `marketplace.item` and `marketplace.install`, for members
  of the active organization.

The app's product is its `bitakit.bundle`; the list shows that product's items and those for every
BitaKit app. Configure the marketplace's address and publish the operations in `bitakit.config.ts`:

```ts
export default defineBitaKit({
  configOverrides: { marketplace: { catalog: { url: 'https://marketplace.bitakit.app' } } },
  server: { publish: ['marketplace.*'] },
});
```

With the operations published, the page shows this organization's install state and installs.
Without them it is **browse-only**: it reads the public API from the browser and offers downloads.

### Installers

The plugin installs nothing itself. The plugin that owns a format adds one file per kind:

```ts
// src/plugins/templates/server/contributions/marketplace-installers/template.ts
import { defineMarketplaceInstaller } from '@bitakit/marketplace';

export default defineMarketplaceInstaller({
  kind: 'knightcms.template',
  // [{ id, version }] this organization has: drives "installed" and "update"
  installed: ({ ctx, services }) => services.templates.fromMarketplace(ctx.organization.id),
  // only for items not installed yet; leave it out for "installable"
  check: (listing, { services }) =>
    services.mail.ready() ? undefined : { state: 'needs', reasons: ['A mail sender'] },
  // file: the artifact's bytes, already checked against the listing's sha256
  install: async ({ listing, file }, { ctx, services }) => {
    const template = await services.templates.import(file!, ctx);
    return { href: `/templates/${template.id}`, message: `${listing.title} is installed.` };
  },
});
```

An item whose kind has no installer, or a `build` kind, shows as unavailable. The operations only
require a member of the active organization: `install` checks the person's own permission.

## Source responsibilities

| File                     | Owns                                                             |
| ------------------------ | ---------------------------------------------------------------- |
| `src/ids.ts`             | Id, version, range and path shapes                               |
| `src/kind.ts`            | Kinds, their status and BitaKit's own kinds                      |
| `src/product.ts`         | Product profiles                                                 |
| `src/listing.ts`         | Listings and artifacts                                           |
| `src/curation.ts`        | Categories, item records, suggestions, kind decisions            |
| `src/catalog.ts`         | `checkCatalog`: references between records, the resolved catalog |
| `src/catalog-views.ts`   | Lists, facets and item pages from a resolved catalog             |
| `src/api.ts`             | The `/v1` paths, answers and client                              |
| `src/filters.ts`         | The filter URL parsers (nuqs)                                    |
| `src/installer.ts`       | The installer contract and its contribution kind                 |
| `src/index.ts`           | Public exports and `jsonSchemas()`                               |
| `src/configs/catalog.ts` | The marketplace's address (`catalog.url`)                        |
| `src/services/browse.ts` | The page's data, through the operations or the public API        |
| `src/actions/`           | `marketplace.open`, `marketplace.install`                        |
| `src/server/`            | Catalog client, installers registry, the three operations        |
| `src/ui/components/`     | The shared UI (`@bitakit/marketplace/ui`)                        |
| `src/ui/pages/`          | The in-app pages                                                 |
| `discovery.mjs`          | The `marketplace.installers` contribution kind                   |

See `AGENTS.md` for the rules.
