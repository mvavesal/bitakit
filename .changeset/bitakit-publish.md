---
'@bitakit/cli': patch
---

New command `bitakit publish`: inside a plugin package it hands one version in to a BitaKit marketplace as
a draft and prints its preview link (`--submit` also hands it in for review). It writes the listing itself
from `package.json` (name, version, description, `bitakit.title`, `memberOf`, `dependencies`), npm's
integrity of the version and the package's `marketplace/` folder (`icon.*`, `cover.*`, `screenshots/`,
`videos/`, an optional `README.md` and a `listing.json` with only the fields set by hand). `--dry-run`
prints the listing and the files and sends nothing; `--json` is for scripts and agents. The publisher key
is read from `BITAKIT_MARKETPLACE_TOKEN` only. A folder that already holds one complete version is handed in
as it is (`bitakit publish <folder>`).
