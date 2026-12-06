---
'@bitakit/cli': patch
---

`bitakit publish` knows an item's page: for a version that is published already it hands in only the
changed page of the `marketplace/` folder (or nothing, with exit code 0), and a page that was edited on the
marketplace's website is never overwritten silently. When both changed, the command asks in a terminal and
stops elsewhere; `--page folder` or `--page site` decides. The JSON result gains `change` (`version`, `page`
or `none`).

New command `bitakit marketplace pull`: writes the item's page as the marketplace shows it into
`marketplace/` (text, icon, cover, screenshots in page order, videos, and `title`, `summary`, `docs` in
`listing.json`), with `--dry-run`, `--yes` and `--json`.

A marketplace without item pages is used as before.
