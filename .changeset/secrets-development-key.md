---
'@bitakit/secrets': patch
---

`defineSecrets()` needs no key in development: a dev server without `BITAKIT_SECRETS_KEY` makes one, once, and keeps it in `.data/secrets-key`. Every other server still refuses to start without a key.
