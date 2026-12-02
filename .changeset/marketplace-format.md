---
'@bitakit/marketplace': patch
---

New package `@bitakit/marketplace`: the format of the BitaKit marketplace. `listingSchema` (`bitakit.listing@1`, one immutable item version with its product and range, contents, needs and a file or npm artifact), `productSchema` (`bitakit.product@1`, a product's profile with the kinds it owns), `kindSchema` with `bitakitKinds`, and the super admin's records (`kindDecisionsSchema`, `categorySchema`, `suggestionsSchema`, `itemRecordSchema`). `checkCatalog(input)` validates every record and the references between them and returns the resolved catalog with its issues; `jsonSchemas()` exports the records as JSON Schema.
