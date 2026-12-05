---
'@bitakit/discovery': patch
---

A catalog package's server half (`bitakit.server` of a package listed under `catalog`) is now part of the
build, apart from the server plugins: `src/bitakit.gen.server.ts` exports `createCatalogServerPlugins()`,
which returns those halves. They are never started and their operations are never exposed; the app reads
their contributions and gates them per request itself (a server cannot load a plugin later, so the half
must be in the build from the start). The export appears only when a catalog package has a server half.
