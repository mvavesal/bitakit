---
'@bitakit/integrations': patch
---

A connection's secrets are sealed for the row's owner, so they open again in an app whose owner is not the organization. The address may name the owner (`path: '/hooks/{owner}'`), `receive` takes that owner, and `integrations.received` carries `ownerId`. `onReceived(keeper)` is for code that must not miss an event: the publishing job waits for it and tries again when it fails.
