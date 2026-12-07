---
'@bitakit/cli': patch
---

Three commands build an item's marketplace page. `bitakit marketplace init` writes the page skeleton (`marketplace/listing.json`, `README.md` from the page outline with generated tables, `shots.json`), both agent skills and the marketplace's MCP config. `bitakit marketplace shots` takes the pictures of `marketplace/shots.json` at the standard sizes (phone, tablet, laptop, large; light and dark) from the playground or `--url`, with `--scene`, `--only`, `--sheet` and `--json`. `bitakit marketplace check` lists what the page still lacks by name with the fix (`--json`, exit 0 when ready), and `bitakit publish --dry-run` carries the same list. `bitakit build` also writes `dist/plugin.provides.json` (pages, Actions, services, settings, configs, slots, events, server operations). The new skill `bitakit-plugin-publishing` ships with the CLI. The starter rules now come from `@bitakit/marketplace-format`.
