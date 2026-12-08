---
'@bitakit/marketplace': patch
---

Publisher pages: `/v1/items?publisher=` lists one publisher's items and `/v1/publishers/<id>` reads its
profile (`PublisherProfile`: name, logo, trust, bio, website, item count; `client.publisher`, operation
`marketplace.publisher`). `ItemDetail` takes `more` (a "More from …" row of the publisher's other items)
and `publisherHref` (the publisher's name links to its page); `PublisherHead` draws a publisher page's
head. Apps get `/marketplace/<publisher>`, and their item pages show the publisher's other items.
