# @bitakit/jobs

## 0.3.4

### Patch Changes

- ef29534: A job can say `long: true`: its worker holds it for as long as it runs. Before, every job that took longer than the lease (a minute) was started a second time by the next worker that looked. A worker that stood still for so long that another one took its long job is told by the job's `signal`.

## 0.3.3

### Patch Changes

- 00c5a6d: Each README opens with the package's preview card, and each description fits a marketplace summary (120 characters at most).

## 0.3.2

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.1

### Patch Changes

- 89c129a: Three new packages the plugins stand on. `@bitakit/data`: every plugin brings its own tables in
  `server/models/*.zmodel`; the build joins them into one schema with migrations and refuses
  anything that removes or renames, and `@@owner(<field>)` / `@@person(<field>)` say whose rows they
  are. `@bitakit/jobs`: work kept in the app's database and tried again until it is done
  (`defineJob`, `queue.add`, `addOnce`). `@bitakit/server-settings`: a person's own and an
  organization's settings kept on the server.
