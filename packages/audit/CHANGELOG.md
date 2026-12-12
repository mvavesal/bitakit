# @bitakit/audit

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
