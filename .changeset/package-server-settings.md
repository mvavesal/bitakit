---
'@bitakit/discovery': patch
---

`configOverrides` in `bitakit.config.ts` now reach the server services of an installed plugin
package. Before, an entry for a package plugin was left out of the generated server file, so a
package's server half could not be configured by the app.
