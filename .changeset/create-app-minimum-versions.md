---
'@bitakit/create-app': patch
---

Generated apps and plugin packages depend on `@bitakit/discovery` and `@bitakit/shell` from 0.3.7, the releases that read the themes and agent skills plugin packages ship, so a resolver that skips fresh releases or an older lockfile cannot install versions without them.
