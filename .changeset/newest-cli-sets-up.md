---
'@bitakit/marketplace-format': patch
'@bitakit/marketplace': patch
---

The install steps set a package up with `npx @bitakit/cli@latest setup <name>`, so they also work in an app whose own CLI is older than the `setup` command. The app's CLI stays as it is.
