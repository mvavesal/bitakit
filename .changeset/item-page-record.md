---
'@bitakit/marketplace': patch
---

New record `bitakit.page@1` (`pageSchema`, `pageFields`, `listingPage`, `pageFiles`): an item's page (title,
summary, text, icon, cover, pictures, videos, documentation link), which its publisher can change without a
new version. A listing keeps the same fields as the page its version came with. `checkCatalog` takes an
optional `page` per item and checks it; cards and `itemDetail` show an item's own page at every version, and
the newest listing's page for an item without one. `jsonSchemas()` includes `page`. Stored listings and the
`/v1` answers keep their shape.
