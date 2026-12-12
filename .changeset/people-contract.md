---
'@bitakit/core': patch
'@bitakit/ai': patch
'@bitakit/ai-credits': patch
---

Who the people of an organization are is now one contract, `organizationPeople` in `@bitakit/core`
(`members(organizationId, ids?)`), answered by the app's sign-in. `@bitakit/ai` and
`@bitakit/ai-credits` ask it (`peopleNames`) and no longer read the sign-in's tables `member` and
`user` by name; where the app's sign-in does not answer yet, the tables are still read for one more
release. `memberNames` is deprecated.
