---
'@bitakit/marketplace': patch
---

A plugin package's listing says which replaceable parts of an app it fills. The kind `bitakit.plugin` lists
the parts as its `contains` ids (`pluginParts`: `layout.app`, `layout.auth`, the screens of `@bitakit/shell`
and the sign-in screens of `@bitakit/better-auth-ui`), and `packageContains` reads a package's
`dist/plugin.slots.json` (`slotManifestSchema`) into a listing's `contains`; `sameContains` compares two.
Nobody writes it by hand: a marketplace reads it from the published package.

The Install dialog of such an item gains the step "Choose it for your app" with the command
(`chooseCommand(item)`: `npx bitakit shell use <package>`, with `--all` when the package fills more than
the app's frame), and the Uninstall dialog asks to remove its entries from `choose`.
