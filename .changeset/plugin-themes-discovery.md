---
'@bitakit/discovery': patch
---

Plugins ship themes in `themes/<id>.json`, like `locales/<lang>.json`: an app plugin in `src/plugins/<id>/themes/`, an installed plugin package in `themes/` beside its built entry (`dist/themes/`). With `@bitakit/shell` installed, discovery passes them to Shell's new `pluginThemes` option by plugin ID (enabled plugins and startup packages only). A theme file that is not JSON, lacks a string `id` or `name`, or repeats an `id` within its plugin fails generation with the file name; app themes get the same check. `describeModule` lists a module's `themes` beside its `locales`, and `readThemeFiles` is exported for tools.
