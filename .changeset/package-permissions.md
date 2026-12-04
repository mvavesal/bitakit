---
'@bitakit/cli': patch
'@bitakit/discovery': patch
---

`bitakit build` ships a plugin's `permissions.ts` in both entries, as an app's own plugin does,
with `PermissionMap` types; built packages dropped it before. It also writes
`dist/plugin.permissions.json`: what the plugin declares, each server operation's literal
`access`, and the source files whose values are not literals, so tools such as the marketplace
read permissions instead of asking publishers to list them. A `permissions.ts` without a default
export now fails the build, naming the file. Discovery's `describeModule` reports `permissions`,
server operations carry their literal `access`, and `describePermissions(file)` reads a
`permissions.ts` without running it.
