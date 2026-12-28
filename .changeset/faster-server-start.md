---
'@bitakit/next': patch
---

`next start` no longer runs discovery. `withBitaKit` ran it in every phase, also when a built app was started: there it only rewrote the generated files the build had already used. In an app of 56 plugins that cost 3 to 5 seconds on every start of the server; the first request is now answered after 1.4 s instead of 4.5 to 6 s. A build and the development server run discovery as before.
