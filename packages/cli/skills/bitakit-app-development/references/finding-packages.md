# Find a package before building one

Use this when the user wants something a package may already do: a sign-in, another frame or
sign-in page, search, scheduled jobs, a CMS, translations, email. One install of a published
package replaces a new plugin; build your own only when nothing fits.

## Ask the marketplace

The BitaKit marketplace (`https://marketplace.bitakit.app`) lists BitaKit's packages and those of
other publishers, with what each needs and adds. Ask it in either way; both answer the same.

**Its MCP server**, `https://marketplace.bitakit.app/mcp`, when the session has it. A plugin
package has it in its `.mcp.json`, and `npx bitakit marketplace init` writes that file into any
project; elsewhere add it with
`claude mcp add --transport http bitakit-marketplace https://marketplace.bitakit.app/mcp`:

| Tool              | Answers                                                                             |
| ----------------- | ----------------------------------------------------------------------------------- |
| `catalog_search`  | The items that fit a need in words ("sign in with email and Google"), best first    |
| `catalog_items`   | Items by filter: `kind`, `category`, `contains` (for example `layout.app`), `scope` |
| `catalog_item`    | One item: its page, versions, publisher, what it needs and the permissions it adds  |
| `catalog_install` | The install steps of one version: commands and steps in order                       |

**Its read-only API**, without MCP: `GET https://marketplace.bitakit.app/v1/items?q=<words>` (also
`kind`, `category`, `contains`, `scope`), then `GET /v1/items/<publisher>/<slug>` for one item.

## Choose and install

- Read the item before choosing it: its summary, `needs.plugins`, `needs.setup` and the
  permissions it adds. Prefer an Official publisher's item when two fit equally; tell the user
  which item and version you chose and why, and ask when the choice changes what they get.
- Use only items whose product is BitaKit (`*`) or the user's own product, and the version the
  install steps name.
- Follow `catalog_install` (or the item's Install dialog) in order: the plugins it needs, then
  `npm install <name>@<version>`, its setup, the permissions it adds granted in the app's
  `roles.ts` (see [roles-and-permissions.md](roles-and-permissions.md)), for a frame or screen
  the `npx bitakit shell use …` command it gives, for an item with agent skills
  `npx bitakit init --update-agent-files` (it copies them into `.agents/skills/` and
  `.claude/skills/`), then build.
- Then read the package's own `AGENTS.md` in `node_modules/<name>`, run `npx bitakit doctor` and
  the checks of [testing-and-preview.md](testing-and-preview.md).
- Items whose type is Instant are installed by people from the Marketplace page of their app, not
  with npm: tell the user where to find it.

Nothing fits: build it as a plugin ([plugins-and-pages.md](plugins-and-pages.md)), and say which
items you looked at.
