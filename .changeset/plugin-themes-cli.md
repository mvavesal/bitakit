---
'@bitakit/cli': patch
---

`bitakit add theme <id>` writes a starter theme (`$schema`, id, name and paired light and dark colors): `src/themes/<id>.json` in an app, a plugin's `themes/<id>.json` with `--plugin`, or `src/themes/<id>.json` in a plugin package. `bitakit build` copies a package's themes to `dist/themes/` and lists them (id and name) in `dist/plugin.provides.json`; a broken theme file fails the build with its name, and a package with nothing to compile (only themes) still gets its `dist/plugin.js`. A package with themes and no page is the new page sort `theme`: `marketplace init` writes one scene per theme that opens Settings → Themes and chooses it, `shots` photographs it on a laptop and a phone in light and dark, and `check` accepts the sort.
