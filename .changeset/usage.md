---
'@bitakit/usage': patch
---

New package `@bitakit/usage`: counts per organization and hour (`record`, synchronous and without
I/O), totals for plan ceilings (`total`) and days for charts (operation `usage.days`). The calls
of an API key are counted by themselves as meter `api`.
