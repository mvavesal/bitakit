# @bitakit/files consumer guide

This guide is for using the package. Changes to the package follow the repository root rules.

## What it is for

The files of an organization inside an app: an upload is kept once with a storage provider, its
row lives in the plugin's own table `StoredFile`, and only members of its organization get it
back. Use it for attachments, logos, exports: anything a plugin stores as a file.

## Composition

Install the package beside `@bitakit/data`. Discovery installs the plugin (ID `files`) from the
package metadata and with it the file kind `storage-providers`. After installing it run
`npx bitakit setup @bitakit/files` (an app created with the package has it) and
`npx bitakit-data migrate`. Bytes do not travel through operations, so the setup adds one route:

```ts
// src/app/api/files/[[...path]]/route.ts
import { filesHandler } from '@bitakit/files/handler';
import { server } from '@/bitakit.gen.server';

export const { GET, HEAD, POST } = filesHandler(server);
```

It also lets the browser call the two listing operations (`server: { publish: ['files.*'] }` in
`bitakit.config.ts`) and grants `files: ['manage']` to owner and admin in `src/roles.ts`: they may
remove files. Change it there.

## Taking and giving a file

- `POST /api/files`: the body is the file, its name in the header `x-file-name` (URL-encoded);
  a form (`multipart/form-data`, field `file`) works too. Answers 201 `{ data: file }`. Only a
  signed-in member with an organization open, and only from the app's own origin.
- `GET /api/files/<id>/<name>`: the file, for a member of its organization. Anyone else gets 404. The name in the address is for people; the id decides.
- A file's type is read from its bytes, never from the name or what the browser says. A file
  whose type cannot be told, or that looks like a page (HTML), is refused. A file leaves with
  `nosniff`, a sandboxing policy and its stored type; SVG and text only as a download.
- An app that serves files from its own route (its own tables) uses the same rules:
  `fileResponse(request, file, bytes, { cacheControl, crossOrigin, disposition })` from
  `@bitakit/files/handler`. The options are the app's cache decision; the safety headers stay.
- From server code: `getService(services, files).put(ctx, { name, bytes })`, `.read(ctx, id)`,
  `.get`, `.list`, `.remove`. Store the returned `id` in your own table (a plain id, no relation).

Operations: `files.list` (members), `files.remove` (permission `files: ['manage']`);
`files.put` and `files.read` exist for the route only and are not exposed.

## Where the bytes lie

A storage provider is a file: `server/contributions/storage-providers/<name>.ts`, default
export `defineStorageProvider({ label, config?, create(config) })` answering `put`, `get` and
`delete`. Its name is `<plugin>.<file>`. The package brings `files.local` (the server's disk,
`.data/files`). The app picks one:

```ts
// bitakit.config.ts
configOverrides: { files: { provider: 'files.local', config: { directory: '/var/app/files' } } }
```

An app with its own storage file kind reuses the disk driver: `import local from
'@bitakit/files/local'` and `local.create({ directory })`.

Every row remembers the provider it was written to, so files written before a change of provider
still open while that provider stays installed. Keys are built by the server
(`o/<organization>/f/<id>`); a driver refuses any other shape.

| Setting    | Default       | Meaning                       |
| ---------- | ------------- | ----------------------------- |
| `provider` | `files.local` | Where new files go            |
| `config`   | `{}`          | That provider's configuration |
| `maxBytes` | 20 MB         | The largest file              |

## Limits

- This package has no screen yet (no upload field, no file list).
- One provider is brought: the local disk, which fits one server. An object store (S3 and
  alike) is a provider another package brings; none is published yet.
- No folders, versions, image sizes or public links. A file is private to its organization.
- A file is read whole into memory (20 MB limit); no streaming, no direct upload to a bucket.
- `database.removeOwner` removes rows, not bytes: call `purge(ownerId)` first.
- `usage(ownerId)` tells how much an organization keeps; nothing limits it yet.
