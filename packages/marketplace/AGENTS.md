# @bitakit/marketplace — guide for agents

> For agents building an app with this package (it ships in `node_modules/@bitakit/marketplace`).
> To change the package itself, follow the repository's own AGENTS.md instead.

The format of the BitaKit marketplace, one catalog for every BitaKit product. It defines the
records and checks a catalog; it reads no files, serves nothing and installs nothing.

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
  `sha256`) or an npm package (`name`, `version`, `integrity`). Listings never carry categories,
  featured or hidden; those are the marketplace's item record (`itemRecordSchema`).
- **Product profile** (`bitakit.product@1`, `productSchema`): `id` (= `bitakit.bundle`), name,
  summary, optional homepage and logo, and the kinds the product owns, each `<product>.<name>`.
- **Kind** (`kindSchema`): `installWay` `in-app` (data the product installs itself, also on a
  shared cloud) or `build` (code), the file `formats` it owns and the `contains` ids a listing may
  count. BitaKit's own kinds are `bitakitKinds` (`bitakit.plugin`, build, npm packages).
- **Curation**: `kindDecisionsSchema` (`approved` / `rejected`; no entry = proposed),
  `categorySchema` (`archived` keeps old references resolvable), `suggestionsSchema`
  (`contains id → category id`), `suggestCategories(contains, map)`.

## Check a catalog

`checkCatalog({ products, kindDecisions, categories, suggestions, items })` takes records as
`{ source, value }` (the source names the record in issues, for example its file path) and
returns `{ catalog, issues }`. It never throws for bad data. It rejects, per record:

- unknown fields and malformed ids, versions, ranges and paths (no `..`, no absolute paths);
- a product declaring another product's kind, a kind or product declared twice, a format owned
  by two kinds;
- a listing whose kind is unknown or not approved, whose artifact does not match its kind (npm
  only for `build` kinds; a file's format must be one of the kind's formats), whose contents the
  kind does not list, or whose product is unknown; a product's kind works only with that product;
- item records naming unknown or archived categories; suggestions with unknown contents or
  inactive categories; duplicate item versions.

Listings with problems are left out of the resolved catalog; versions are sorted newest first.
`jsonSchemas()` returns the record schemas as JSON Schema for tools outside TypeScript.

## Rules

- Keep the format the only shared contract: a product's own format stays with the product; the
  marketplace never parses it.
- Never set an item's kind by hand; it follows the artifact.
- Store categories and curation on the marketplace's item record, never in a listing.
