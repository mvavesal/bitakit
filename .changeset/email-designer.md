---
'@bitakit/email-designer': patch
---

New package `@bitakit/email-designer`: emails designed from blocks. The canvas, fourteen standard
blocks and six starting emails (moved from KnightCMS; block ids unchanged), a store on its own two
tables with versions, languages and publishing, the rendering to HTML (MJML) and the sending of a
published email through the app's email provider. An app that keeps documents elsewhere fills
`EmailDocumentStore` and uses the same rules (`@bitakit/email-designer/render`).
