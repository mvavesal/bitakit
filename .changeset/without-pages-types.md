---
'@bitakit/discovery': patch
---

The generated `withoutPages` (`plugins.overrides.<id>.pages: false`) type-checks for every installed package plugin: it no longer constrains the plugin's `ui` type, which failed an app's build for packages whose `ui` is typed differently (seen with next-intl).
