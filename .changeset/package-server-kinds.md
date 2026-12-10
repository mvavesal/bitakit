---
'@bitakit/cli': patch
---

`bitakit build` puts a package's files of server kinds into its server half: a package now
brings a job, a notification topic or an audit event as a file
(`server/contributions/<kind>/<name>.ts`), for its own kinds and those of the packages it
depends on. Before, such a file in a package was built but never registered.
