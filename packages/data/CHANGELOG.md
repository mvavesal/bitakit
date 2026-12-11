# @bitakit/data

## 0.3.1

### Patch Changes

- 89c129a: Three new packages the plugins stand on. `@bitakit/data`: every plugin brings its own tables in
  `server/models/*.zmodel`; the build joins them into one schema with migrations and refuses
  anything that removes or renames, and `@@owner(<field>)` / `@@person(<field>)` say whose rows they
  are. `@bitakit/jobs`: work kept in the app's database and tried again until it is done
  (`defineJob`, `queue.add`, `addOnce`). `@bitakit/server-settings`: a person's own and an
  organization's settings kept on the server.
- Updated dependencies [5296324]
- Updated dependencies [49fcc49]
- Updated dependencies [2443a26]
  - @bitakit/core@0.3.10
