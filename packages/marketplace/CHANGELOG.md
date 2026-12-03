# @bitakit/marketplace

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
