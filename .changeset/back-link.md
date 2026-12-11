---
'@bitakit/ui': patch
'@bitakit/email-designer': patch
---

`BackLink` in `@bitakit/ui/components`: the small "← All …" link above a page's title, a ghost
button with the router's link (`as={Link}`). The email designer uses it instead of its own link.
The Emails list is a plain table like the other lists, and an empty list shows its "New email"
button once, in the header.
