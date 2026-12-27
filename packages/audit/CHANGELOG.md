# @bitakit/audit

## 0.3.4

### Patch Changes

- 768b5bf: The guide and the marketplace page name `npx bitakit setup`; the setup steps are only what a person has to do.

## 0.3.3

### Patch Changes

- 58130b3: Each server operation writes its permission as a literal in its own file, so the build's permission record (`dist/plugin.permissions.json`) names the permission of every operation, and the marketplace shows it. Before, the record listed these operations as unreadable.
- 00c5a6d: Each README opens with the package's preview card, and each description fits a marketplace summary (120 characters at most).

## 0.3.2

### Patch Changes

- 2abd503: Each package names its plugin (`bitakit.title`, sentence case): lists such as Settings › Plugins show "Audit log" or
  "AI assistant" instead of the package name "@bitakit/audit". `scripts/check-plugin-titles.mjs` holds every package to it.

## 0.3.1

### Patch Changes

- 16c6d22: New package `@bitakit/audit`: the log of an organization. Events live in the plugin's own table
  `AuditEvent`; plugins say which of their operations are worth a row as files
  (`server/contributions/audit-events/<name>.ts`, `defineAuditEvent`); code may record an event in
  the transaction of its change (`record(ctx, event, tx)`). Reading needs the permission
  `audit: ['read']`: `audit.list` with filters and paging, `audit.actions`. No screen yet.
