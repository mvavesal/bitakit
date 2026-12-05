---
'@bitakit/marketplace': patch
---

`marketplace.open` shows how many items have an update as its badge ("Marketplace 2", with
"2 updates available" as its hint) wherever the host places it. The provider
`marketplace.updates` hands the app's packages from its runtime inventory to the new
`marketplace.browse.checkUpdates`, which loads the list once and counts packages with a newer
version and, with the operations published, Instant items with an update into
`state.updates` (`{ count, status }`). It counts again after an install or uninstall and when
the signed-in person or the active organization changes. The new config
`catalog.updates: false` turns the count, its request and the badge off. The badge needs
`@bitakit/core` 0.3.7 and a renderer that shows Action badges.
