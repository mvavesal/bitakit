---
'@bitakit/discovery': patch
---

`plugins.overrides.<id>.pages: false` in `bitakit.config.ts` keeps a plugin on – its services, actions, data, events and slots – but leaves its pages out, for a local plugin and for an installed package alike. For an app that uses a package's engine and draws its screens itself. `bitakit describe` and the doctor see the same set of pages; hide the plugin's links to them with `actions.overrides`.
