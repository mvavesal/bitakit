---
'@bitakit/files': patch
---

`fileResponse` takes the app's own cache policy, disposition and cross-origin choice (a public file on a storefront); the safety headers stay the package's. The local disk provider can be imported as `@bitakit/files/local`, so an app with its own storage kind can reuse the driver.
