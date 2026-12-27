# @bitakit/files

![BitaKit Files. Upload, keep, and deliver files.](https://raw.githubusercontent.com/mvavesal/bitakit/main/docs/assets/package-previews/files.webp)

Files for BitaKit apps: an organization's uploads, kept once with a storage provider and given
back only to its members.

```bash
npm install @bitakit/files
npx bitakit setup @bitakit/files
npx bitakit-data migrate
```

The setup publishes its operations, grants `files` to owner and admin and adds the route the bytes
travel on:

```ts
// src/app/api/files/[[...path]]/route.ts
import { filesHandler } from '@bitakit/files/handler';
import { server } from '@/bitakit.gen.server';

export const { GET, HEAD, POST } = filesHandler(server);
```

`POST /api/files` takes a file (its type is read from the bytes; pages and unknown kinds are
refused), `GET /api/files/<id>/<name>` gives it back with safe headers. Rows live in the
plugin's own table; the bytes lie with a storage provider, which a plugin brings as a file
(`server/contributions/storage-providers/<name>.ts`). The package brings the local disk.

This package has no screen yet. See `AGENTS.md` for the details.
