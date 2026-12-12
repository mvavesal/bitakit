---
'@bitakit/marketplace': patch
---

The update count is not requested while nobody is signed in: an app that serves the marketplace's operations
refused that request on every sign-in page (401). Browse-only apps count as before.
