# @bitakit/usage

## 0.3.2

### Patch Changes

- 0cca953: A counted event can name a `place` inside its owner (a workspace, the same word as the inbox's places); `UsageHour` gets the column `place` (default empty), so an app adds it with its next migration.

## 0.3.1

### Patch Changes

- 16c6d22: New package `@bitakit/usage`: counts per organization and hour (`record`, synchronous and without
  I/O), totals for plan ceilings (`total`) and days for charts (operation `usage.days`). The calls
  of an API key are counted by themselves as meter `api`.
