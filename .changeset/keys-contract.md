---
'@bitakit/core': patch
---

An organization's API keys are now one contract, `organizationKeys` in `@bitakit/core` (`verify`, `get`, `list`,
`replaceMetadata`), answered by the app's sign-in. Code that checks or lists keys asks it and no longer imports a
sign-in engine's key code.
