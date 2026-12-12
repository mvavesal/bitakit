---
'@bitakit/cli': patch
---

`bitakit build`: each half of a plugin names only the dependencies that have that half. A plugin that depends on a browser-only plugin (the email designer on Property inspector) no longer stops the app's server from starting.
