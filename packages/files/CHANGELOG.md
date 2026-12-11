# @bitakit/files

## 0.3.1

### Patch Changes

- 16c6d22: New package `@bitakit/files`: the files of an organization. Rows live in the plugin's own table
  `StoredFile`; the bytes lie with a storage provider, which plugins bring as files
  (`server/contributions/storage-providers/<name>.ts`, `defineStorageProvider`; the package brings
  `files.local`). `filesHandler(server)` from `@bitakit/files/handler` is the one route an app
  mounts for uploads and delivery: the type is read from the bytes, pages and unknown kinds are
  refused, files leave with safe headers. Operations `files.list` and `files.remove`. No screen
  yet.
