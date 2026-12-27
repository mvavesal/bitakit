# The marketplace's MCP server

The BitaKit marketplace answers agents over MCP at `https://marketplace.bitakit.app/mcp`
(Streamable HTTP, server name `bitakit-marketplace`). Use it to see what exists before you build,
and, with the publisher's key, to read what was handed in.

## Search before you build

Ask before you start a package: one install of a published item replaces a new plugin.

1. `catalog_search` with the need in words ("show prices in the visitor's currency").
2. Read the best answers with `catalog_item`: the summary, what it needs, the permissions it
   adds.
3. An item fits: tell the user which one and why, and offer to install it instead
   (`catalog_install` has the steps). Nothing fits: build, and say which items you looked at.

The search always answers something, also for a need nothing covers. Judge the answers by what
the items say, not by the fact that they came back.

## The tools

Open to everyone:

| Tool               | Answers                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| `catalog_search`   | The items that fit a need in words, best first                                                     |
| `catalog_items`    | Items by filter: `kind`, `category`, `contains` (for example `layout.app`), `scope`                |
| `catalog_item`     | One item: its page, versions, publisher, what it needs and the permissions it adds                 |
| `catalog_install`  | The install steps of one version: commands and steps in order                                      |
| `catalog_plan`     | One plan for several items in a new signed-in app: what is added, setup, permissions, the commands |
| `catalog_products` | The products the marketplace knows                                                                 |

With a publisher key:

| Tool                 | Does                                                                   |
| -------------------- | ---------------------------------------------------------------------- |
| `publish_overview`   | The publisher, its items and the versions handed in, with their status |
| `publish_items_get`  | One item's versions with status and the reviewer's note                |
| `publish_submission` | One hand-in: its preview and what stops it from being submitted        |
| `publish_submit`     | Hands a draft in for review. Only when the user asked to submit it     |
| `publish_discard`    | Discards a draft. Only when the user asked for it                      |

Files do not go in over MCP: a version and its page are handed in with `npx bitakit publish`.
The server also has no page check; run `npx bitakit marketplace check` in the package.

Without MCP the same catalog is a read-only API:
`GET https://marketplace.bitakit.app/v1/items?q=<words>`, then
`GET https://marketplace.bitakit.app/v1/items/<publisher>/<slug>`.

## The project's MCP config

`npx bitakit marketplace init` adds the server to the project's `.mcp.json`, so a session that
starts in the folder has it. Other servers in the file stay, and so does an entry of this name
that is there already:

```json
{
  "mcpServers": {
    "bitakit-marketplace": {
      "type": "http",
      "url": "https://marketplace.bitakit.app/mcp",
      "headers": { "Authorization": "Bearer ${BITAKIT_MARKETPLACE_TOKEN:-}" }
    }
  }
}
```

- The key comes from the environment variable `BITAKIT_MARKETPLACE_TOKEN` when the session is
  started. Without it the header is empty and the catalog tools work; the publisher tools answer
  that a sign-in is needed.
- Never replace `${BITAKIT_MARKETPLACE_TOKEN:-}` with a key, and never put a key into the
  address. The file is committed; a key in it is public.
- A session that started before the file existed has to be started again to see the server.
  Claude Code also takes it by hand:
  `claude mcp add --transport http bitakit-marketplace https://marketplace.bitakit.app/mcp`.
