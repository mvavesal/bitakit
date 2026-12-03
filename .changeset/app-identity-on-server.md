---
'@bitakit/core': patch
'@bitakit/discovery': patch
'@bitakit/cli': patch
---

Services and server operations know which app they serve: `application` (`{ bundle, version }`)
in the service context and in `execute`. Discovery writes the app's bundle and package metadata
into the generated server file as well as the client file.
