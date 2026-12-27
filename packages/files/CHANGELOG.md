# @bitakit/files

## 0.3.5

### Patch Changes

- 768b5bf: Ships the files an app needs for it in `template/`, so `npx bitakit setup` adds them: the route, the secret box or the link in the navigation. Its marketplace page names only the steps a person has to do.

## 0.3.4

### Patch Changes

- 58130b3: Each server operation writes its permission as a literal in its own file, so the build's permission record (`dist/plugin.permissions.json`) names the permission of every operation, and the marketplace shows it. Before, the record listed these operations as unreadable.
- 00c5a6d: Each README opens with the package's preview card, and each description fits a marketplace summary (120 characters at most).

## 0.3.3

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.2

### Patch Changes

- b33a25a: `fileResponse` takes the app's own cache policy, disposition and cross-origin choice (a public file on a storefront); the safety headers stay the package's. The local disk provider can be imported as `@bitakit/files/local`, so an app with its own storage kind can reuse the driver.

## 0.3.1

### Patch Changes

- 16c6d22: New package `@bitakit/files`: the files of an organization. Rows live in the plugin's own table
  `StoredFile`; the bytes lie with a storage provider, which plugins bring as files
  (`server/contributions/storage-providers/<name>.ts`, `defineStorageProvider`; the package brings
  `files.local`). `filesHandler(server)` from `@bitakit/files/handler` is the one route an app
  mounts for uploads and delivery: the type is read from the bytes, pages and unknown kinds are
  refused, files leave with safe headers. Operations `files.list` and `files.remove`. No screen
  yet.
