# @bitakit/server-settings

## 0.3.5

### Patch Changes

- be8c1a9: The person's and the organization's settings are asked for together. Until now an app start sent the two requests one after the other, so every start waited one round trip longer before its settings were known. Each scope still answers for itself: when the server refuses one, that scope's keys come from this browser as before.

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

- 9f9aba4: A refused or failed request for many settings is no longer repeated key by key: the keys are answered from this
  browser at once. Before, a signed-in person without an organization yet caused one refused request per setting.

## 0.3.1

### Patch Changes

- 89c129a: Three new packages the plugins stand on. `@bitakit/data`: every plugin brings its own tables in
  `server/models/*.zmodel`; the build joins them into one schema with migrations and refuses
  anything that removes or renames, and `@@owner(<field>)` / `@@person(<field>)` say whose rows they
  are. `@bitakit/jobs`: work kept in the app's database and tried again until it is done
  (`defineJob`, `queue.add`, `addOnce`). `@bitakit/server-settings`: a person's own and an
  organization's settings kept on the server.
