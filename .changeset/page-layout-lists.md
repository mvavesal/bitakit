---
'@bitakit/core': patch
---

A page's `layout` may be a list of families in order of preference: `['auth', 'app']` renders the page in
the `auth` family where the app has one (Shell declares it) and in the normal frame elsewhere. A package
uses it for pages that belong in a family only some apps provide, without asking the app for a setting.
Startup stops only when no entry exists. `findPluginPage` (and so `useCurrentPage()`) answers the family the
page renders in; `pageLayout(layout, families)` is the rule on its own, and the types `PageLayout` and
`FoundPluginPage` describe both sides. A single name works as before.
