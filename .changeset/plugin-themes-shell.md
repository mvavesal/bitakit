---
'@bitakit/shell': patch
---

Settings → Themes offers themes that plugins ship (`themes/<id>.json` of an app plugin or an installed plugin package) beside the app's themes, with the source "Plugin" and the key `plugin:<plugin id>:<id>`, so two plugins may use the same id. The new option `pluginThemes` carries them by plugin ID; discovery fills it. An offered theme is never selected by itself. `themeCatalog` takes `plugin` themes by plugin ID, and `themeKey` takes the plugin for that source.
