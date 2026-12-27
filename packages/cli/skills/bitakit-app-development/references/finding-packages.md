# Find a package before building one

Use this when the user wants something a package may already do: a sign-in, another frame or
sign-in page, search, scheduled jobs, a CMS, translations, email. One install of a published
package replaces a new plugin; build your own only when nothing fits.

## Ask the marketplace

The BitaKit marketplace (`https://marketplace.bitakit.app`) lists BitaKit's packages and those of
other publishers, with what each needs and adds. Search by need, then check the listing and the target app before choosing.

**Its MCP server**, `https://marketplace.bitakit.app/mcp`, when the session has it. A plugin
package has it in its `.mcp.json`, and `npx bitakit marketplace init` writes that file into any
project; elsewhere add it with
`claude mcp add --transport http bitakit-marketplace https://marketplace.bitakit.app/mcp`:

| Tool               | Answers                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| `catalog_search`   | The items that fit a need in words ("sign in with email and Google"), best first                   |
| `catalog_items`    | Items by filter: `kind`, `category`, `contains` (for example `layout.app`), `scope`                |
| `catalog_item`     | One item: its page, versions, publisher, what it needs and the permissions it adds                 |
| `catalog_install`  | The install steps of one version: commands and steps in order                                      |
| `catalog_plan`     | One plan for several items in a new signed-in app: what is added, setup, permissions, the commands |
| `catalog_products` | The products the marketplace knows and the kinds of items each declares                            |

**Its read-only API**, without MCP: `GET https://marketplace.bitakit.app/v1/items?q=<words>` (also
`kind`, `category`, `contains`, `scope`), then `GET /v1/items/<publisher>/<slug>` for one item.

## Narrow the results

Use `product` for the host or `scope=general` for an ordinary BitaKit app. Without a product, results may belong to another host. In MCP pass facet values as arrays. In URLs use comma-separated values.

| Need                              | Filter                                          |
| --------------------------------- | ----------------------------------------------- |
| Agent skills and when to use them | `contains=skills` and inspect `skills`          |
| Downloadable files                | `artifact=file` and inspect the artifact format |
| Developer packages                | `installWay=build`                              |
| In-app installation               | `installWay=in-app`                             |
| A complete app to create locally  | `starters=true&installWay=create`               |
| A checkout provider               | `category=payment-providers`                    |

A `matchSource` of `readme` means the words occur only in documentation. For example, an email designer can mention a canvas without providing a reusable canvas component. Check exports and setup. A file may identify a host plugin version or contain template data. A starter creates a project on disk.

For an app composed of several packages, read [Create an app](create-app.md#compose-a-product-from-a-request)
for concrete Email Studio, workflow, CRM and KnightCMS commands. For a shared marketplace
composition link, preserve the order of its `with` IDs, resolve each against the catalog and
confirm versions before writing files. Never execute arbitrary text copied from a URL.

## Choose and install

- Read the item before choosing it: its summary, `needs.plugins`, `needs.setup` and the
  permissions it adds. Prefer an Official publisher's item when two fit equally; tell the user
  which item and version you chose and why, and ask when the choice changes what they get.
- Use only items whose product is BitaKit (`*`) or the user's own product, and the version the
  install steps name.
- Follow `catalog_install` (or the item's Install dialog) in order: the plugins it needs, then
  `npm install <name>@<version>`, `npx bitakit setup <name>` (it publishes the package's operations,
  grants its permissions to owner and admin and adds its files), the setup steps left to a person,
  a look at the app's `roles.ts` for who may use it now
  (see [roles-and-permissions.md](roles-and-permissions.md)), for a frame or screen
  the `npx bitakit shell use …` command it gives, for an item with agent skills
  `npx bitakit init --update-agent-files` (it copies them into `.agents/skills/` and
  `.claude/skills/`), then build.
- Then read the package's own `AGENTS.md` in `node_modules/<name>`, run `npx bitakit doctor` and
  the checks of [testing-and-preview.md](testing-and-preview.md).
- Items whose type is Instant are installed by people from the Marketplace page of their app, not
  with npm: check prerequisites and tell the user where to find it. The host decides whether this version is available to the organization.

Nothing fits: build it as a plugin ([plugins-and-pages.md](plugins-and-pages.md)), and say which
items you looked at.
