---
'@bitakit/server-settings': patch
---

A refused or failed request for many settings is no longer repeated key by key: the keys are answered from this
browser at once. Before, a signed-in person without an organization yet caused one refused request per setting.
