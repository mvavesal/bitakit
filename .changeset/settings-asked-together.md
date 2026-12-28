---
'@bitakit/server-settings': patch
---

The person's and the organization's settings are asked for together. Until now an app start sent the two requests one after the other, so every start waited one round trip longer before its settings were known. Each scope still answers for itself: when the server refuses one, that scope's keys come from this browser as before.
