---
'@bitakit/admin-api': patch
---

New package `@bitakit/admin-api`: a signed channel between the operator's own admin app and the
product app. `adminHandler(server)` is the product app's route: it proves each call (HMAC over
timestamp, call name and body) and runs it as a private operation of an `admin/` folder, as the
system caller `admin`; everything else answers the same 404. `adminClient({ url })` is the admin
app's side. A library, not a plugin.
